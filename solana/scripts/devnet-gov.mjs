import { Keypair, SystemProgram, Transaction } from '@solana/web3.js';
import { loadOrCreateKeypair, DEVNET_RPC } from '../settle.mjs';
import { explorerTxUrl, connectionFor, keyPath } from '../lib/cluster.mjs';
import {
  decodeParams,
  decodeProposal,
  decodeRegistry,
  executeIx,
  initFounderIx,
  memberPda,
  paramsPda,
  proposalPda,
  registryPda,
  sponsorMemberIx,
  voteIx,
  proposeIx,
} from '../lib/program.mjs';
import { expectFail, readAccount, sendIx } from '../lib/tx.mjs';
import { votePda } from '../lib/program.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function castVote(conn, voter, proposalId, approve, label) {
  const [vp] = votePda(proposalPda(proposalId)[0], voter.publicKey);
  if (await conn.getAccountInfo(vp, 'confirmed')) {
    console.log(`${label}: 이미 투표됨`);
    return;
  }
  const sig = await sendIx(conn, voter, [voteIx(voter.publicKey, proposalId, approve)]);
  console.log(`${label}: ${link(sig)}`);
}

const GROUPS = [
  { name: '사용자', index: 0, founder: '.keys/founder-user.json', member: '.keys/member-user.json' },
  { name: '광고 자리 제공자', index: 1, founder: '.keys/founder-provider.json', member: '.keys/member-provider.json' },
  { name: '운영', index: 2, founder: '.keys/founder-ops.json', member: '.keys/member-ops.json' },
];

const link = (sig) => explorerTxUrl(sig, 'devnet');

async function fundIfShort(conn, settler, targets, lamports) {
  const short = [];
  for (const kp of targets) {
    const bal = await conn.getBalance(kp.publicKey, 'confirmed');
    if (bal < lamports) short.push(kp.publicKey);
  }
  if (!short.length) return;
  const tx = new Transaction().add(
    ...short.map((to) => SystemProgram.transfer({ fromPubkey: settler.publicKey, toPubkey: to, lamports })),
  );
  tx.feePayer = settler.publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash('confirmed')).blockhash;
  tx.sign(settler);
  const sig = await conn.sendRawTransaction(tx.serialize());
  await conn.confirmTransaction(sig, 'confirmed');
  console.log(`펀딩 ${short.length}곳에 ${lamports / 1e9} SOL씩: ${link(sig)}`);
}

async function main() {
  const conn = connectionFor(DEVNET_RPC);
  const settler = loadOrCreateKeypair(keyPath('.keys/settler.json'));
  const founders = GROUPS.map((g) => loadOrCreateKeypair(keyPath(g.founder)));
  const members = GROUPS.map((g) => loadOrCreateKeypair(keyPath(g.member)));

  await fundIfShort(conn, settler, [...founders, ...members], 30_000_000);

  for (let i = 0; i < 3; i += 1) {
    const [memberKey] = memberPda(founders[i].publicKey);
    if (await conn.getAccountInfo(memberKey, 'confirmed')) {
      console.log(`${GROUPS[i].name} 창립자 이미 등록됨`);
    } else {
      const sig = await sendIx(conn, settler, [initFounderIx(settler.publicKey, i, founders[i].publicKey)]);
      console.log(`${GROUPS[i].name} 창립자 등록: ${link(sig)}`);
    }
    const [mKey] = memberPda(members[i].publicKey);
    if (await conn.getAccountInfo(mKey, 'confirmed')) {
      console.log(`${GROUPS[i].name} 멤버 이미 등록됨`);
    } else {
      const sig = await sendIx(
        conn,
        founders[i],
        [sponsorMemberIx(founders[i].publicKey, members[i].publicKey, i)],
        [members[i]],
      );
      console.log(`${GROUPS[i].name} 멤버 추천 등록: ${link(sig)}`);
    }
  }

  const registry = decodeRegistry((await readAccount(conn, registryPda()[0])).data);
  const before = decodeParams((await readAccount(conn, paramsPda()[0])).data);
  console.log(`현재 분배 ${before.userBps}/${before.providerBps}/${before.opsBps}, 상한 ${before.dailyCap}, 그룹 인원 ${registry.counts.join('/')}`);

  const base = BigInt(Date.now());
  const next = { userBps: 5500, providerBps: 2500, opsBps: 2000, dailyCap: before.dailyCap };

  async function ensureProposal(id, label) {
    const [p] = proposalPda(id);
    if (await conn.getAccountInfo(p, 'confirmed')) {
      console.log(`${label}: 이미 있음`);
      return;
    }
    const sig = await sendIx(conn, founders[0], [
      proposeIx(founders[0].publicKey, id, next.userBps, next.providerBps, next.opsBps, next.dailyCap),
    ]);
    console.log(`${label}: ${link(sig)}`);
    await sleep(800);
  }

  const failId = base;
  await ensureProposal(failId, '반대 시연 제안');
  for (let g = 0; g < 3; g += 1) {
    const approve = g !== 0;
    for (const voter of [founders[g], members[g]]) {
      await castVote(conn, voter, failId, approve, `${GROUPS[g].name} ${approve ? '찬성' : '반대'}`);
      await sleep(800);
    }
  }
  const denied = await expectFail(
    () => sendIx(conn, settler, [executeIx(settler.publicKey, failId)]),
    'strict majority',
  );
  console.log('한 그룹 반대로 실행 거절:', denied.split('\n').find((r) => r.includes('strict majority')) || denied.split('\n')[0]);
  await sleep(800);

  const passId = base + 1n;
  await ensureProposal(passId, '과반 제안');
  for (let g = 0; g < 3; g += 1) {
    for (const voter of [founders[g], members[g]]) {
      await castVote(conn, voter, passId, true, `${GROUPS[g].name} 찬성`);
      await sleep(800);
    }
  }
  const execSig = await sendIx(conn, settler, [executeIx(settler.publicKey, passId)]);
  console.log(`실행 성공: ${link(execSig)}`);

  const after = decodeParams((await readAccount(conn, paramsPda()[0])).data);
  const proposal = decodeProposal((await readAccount(conn, proposalPda(passId)[0])).data);
  console.log(`실행 후 분배 ${after.userBps}/${after.providerBps}/${after.opsBps}, 상한 ${after.dailyCap}`);
  console.log(`제안 ${passId}: 찬성 ${proposal.yes.join('/')} 반대 ${proposal.no.join('/')} 실행 ${proposal.executed}`);
  if (after.userBps !== 5500 || after.providerBps !== 2500 || after.opsBps !== 2000) {
    throw new Error('Params가 바뀌지 않았습니다');
  }
}

main().catch((err) => {
  console.error(err?.stack || err?.message || err);
  process.exit(1);
});
