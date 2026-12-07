import { loadOrCreateKeypair } from '../settle.mjs';
import { explorerTxUrl, connectionFor, keyPath, loadLocalnetFile } from '../lib/cluster.mjs';
import { ensureSol } from '../lib/fund.mjs';
import {
  decodeParams,
  decodeProposal,
  decodeRegistry,
  executeIx,
  memberPda,
  paramsPda,
  proposalPda,
  proposeIx,
  registryPda,
  sponsorMemberIx,
  voteIx,
} from '../lib/program.mjs';
import { expectFail, readAccount, sendIx } from '../lib/tx.mjs';

const GROUPS = [
  { name: '사용자', index: 0, file: '.keys/member-user.json' },
  { name: '광고 자리 제공자', index: 1, file: '.keys/member-provider.json' },
  { name: '운영', index: 2, file: '.keys/member-ops.json' },
];

function line(title, signature, rpc) {
  console.log(`${title}`);
  console.log(`  서명 ${signature}`);
  console.log(`  탐색기 ${explorerTxUrl(signature, 'localnet', rpc)}`);
}

function loadKey(rel) {
  return loadOrCreateKeypair(keyPath(rel));
}

async function main() {
  const state = loadLocalnetFile();
  if (!state?.rpc || !state.keys) {
    throw new Error('solana/.localnet.json 이 없습니다. 먼저 node scripts/localnet-up.mjs 를 실행하세요.');
  }
  const rpc = state.rpc;
  const connection = connectionFor(rpc);
  const founders = state.keys.founders.map((rel) => loadKey(rel));
  const authority = loadKey(state.keys.authority);
  await ensureSol(connection, authority.publicKey, 1);

  const members = [];
  for (const group of GROUPS) {
    const member = loadOrCreateKeypair(keyPath(group.file));
    const sponsor = founders[group.index];
    await ensureSol(connection, sponsor.publicKey, 1);
    await ensureSol(connection, member.publicKey, 1);
    const [memberKey] = memberPda(member.publicKey);
    const existing = await connection.getAccountInfo(memberKey, 'confirmed');
    if (!existing) {
      const sig = await sendIx(
        connection,
        sponsor,
        [sponsorMemberIx(sponsor.publicKey, member.publicKey, group.index)],
        [member],
      );
      line(`${group.name} 멤버 등록`, sig, rpc);
    } else {
      console.log(`${group.name} 멤버는 이미 등록되어 있습니다. ${member.publicKey.toBase58()}`);
    }
    members.push(member);
  }

  const registry = decodeRegistry((await readAccount(connection, registryPda()[0])).data);
  const before = decodeParams((await readAccount(connection, paramsPda()[0])).data);
  console.log(
    `현재 분배 사용자 ${before.userBps} / 제공자 ${before.providerBps} / 운영 ${before.opsBps}, 하루 상한 ${before.dailyCap}`,
  );
  console.log(`그룹 인원 ${registry.counts.join(' / ')} (사용자 / 제공자 / 운영)`);
  console.log('과반 식: 그룹마다 찬성 × 2 > 인원');

  const base = BigInt(Date.now());
  const failId = base;
  const passId = base + 1n;
  const next = {
    userBps: 5500,
    providerBps: 2500,
    opsBps: 2000,
    dailyCap: before.dailyCap,
  };

  const failSig = await sendIx(connection, founders[0], [
    proposeIx(founders[0].publicKey, failId, next.userBps, next.providerBps, next.opsBps, next.dailyCap),
  ]);
  line(`분배 ${before.userBps}/${before.providerBps}/${before.opsBps} → ${next.userBps}/${next.providerBps}/${next.opsBps} 제안 (반대 시연)`, failSig, rpc);

  const votes = [];
  for (let g = 0; g < 3; g += 1) {
    const approve = g !== 0;
    for (const voter of [founders[g], members[g]]) {
      const sig = await sendIx(connection, voter, [voteIx(voter.publicKey, failId, approve)]);
      votes.push(sig);
      line(`${GROUPS[g].name} ${approve ? '찬성' : '반대'}`, sig, rpc);
    }
  }
  const denied = await expectFail(
    () => sendIx(connection, authority, [executeIx(authority.publicKey, failId)]),
    'strict majority',
  );
  console.log('한 그룹이 반대해서 실행이 거절됐습니다.');
  console.log(`  이유 ${denied.split('\n').find((row) => row.includes('strict majority')) || denied.split('\n')[0]}`);
  const stuck = decodeParams((await readAccount(connection, paramsPda()[0])).data);
  console.log(`실행 실패 후 분배 ${stuck.userBps}/${stuck.providerBps}/${stuck.opsBps}, 하루 상한 ${stuck.dailyCap}`);

  const passSig = await sendIx(connection, founders[0], [
    proposeIx(founders[0].publicKey, passId, next.userBps, next.providerBps, next.opsBps, next.dailyCap),
  ]);
  line('세 그룹 과반 제안', passSig, rpc);
  for (let g = 0; g < 3; g += 1) {
    for (const voter of [founders[g], members[g]]) {
      const sig = await sendIx(connection, voter, [voteIx(voter.publicKey, passId, true)]);
      line(`${GROUPS[g].name} 찬성`, sig, rpc);
    }
  }
  const execSig = await sendIx(connection, authority, [executeIx(authority.publicKey, passId)]);
  line('과반 실행 성공', execSig, rpc);

  const after = decodeParams((await readAccount(connection, paramsPda()[0])).data);
  const proposal = decodeProposal((await readAccount(connection, proposalPda(passId)[0])).data);
  console.log(
    `실행 후 분배 사용자 ${after.userBps} / 제공자 ${after.providerBps} / 운영 ${after.opsBps}, 하루 상한 ${after.dailyCap}`,
  );
  console.log(
    `제안 ${passId} 찬성 ${proposal.yes.join('/')} 반대 ${proposal.no.join('/')} 실행 ${proposal.executed ? '됨' : '안 됨'}`,
  );
  if (after.userBps !== 5500 || after.providerBps !== 2500 || after.opsBps !== 2000) {
    throw new Error('Params 가 5500/2500/2000 이 아닙니다');
  }
}

main().catch((err) => {
  console.error(err?.stack || err?.message || err);
  process.exit(1);
});
