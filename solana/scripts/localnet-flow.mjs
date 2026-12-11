import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { createServer } from '../../server/src/http.mjs';
import { anonHash } from '../../server/src/merkle.mjs';
import { connectionFor, explorerTxUrl, loadLocalnetFile, solanaRoot } from '../lib/cluster.mjs';
import { claimPda, decodeClaim } from '../lib/program.mjs';
import { errorText, fetchTx, readAccount } from '../lib/tx.mjs';

const root = solanaRoot();
const repo = join(root, '..');
const port = Number(process.env.PORT || 47911);

function runUp() {
  const result = spawnSync(process.execPath, [join(root, 'scripts/localnet-up.mjs')], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${process.env.HOME}/.cargo/bin:${process.env.HOME}/.local/share/solana/install/active_release/bin:${process.env.PATH}` },
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.status !== 0) {
    if (result.stderr) process.stderr.write(result.stderr);
    throw new Error('localnet-up 실패');
  }
}

async function post(base, path, body) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok || json.ok === false) {
    throw new Error(`${path} 실패 ${res.status} ${json.error || JSON.stringify(json)}`);
  }
  return json;
}

async function main() {
  runUp();
  const state = loadLocalnetFile();
  const connection = connectionFor(state.rpc);
  const server = await createServer({
    host: '127.0.0.1',
    port,
    dataFile: join(repo, 'server/data/localnet-flow.json'),
    adsFile: join(repo, 'shared/ads.sample.json'),
    taxonomyFile: join(repo, 'shared/taxonomy.json'),
  });
  const base = `http://127.0.0.1:${port}`;
  const sigs = {};
  try {
    const anonId = `flow-${Date.now()}`;
    const others = [`flow-b-${Date.now()}`, `flow-c-${Date.now()}`];
    const now = Date.now();
    for (const [i, id] of [anonId, ...others].entries()) {
      await post(base, '/impressions', {
        anonId: id,
        campaignId: 'c_busan_fe',
        surface: 'web',
        kind: 'view',
        ts: now,
        nonce: `flow-${now}-${i}`,
      });
    }
    const settled = await post(base, '/settle', {});
    if (settled.status !== '기록됨' || !settled.signature) {
      throw new Error(`정산이 기록되지 않았습니다. ${settled.status} ${settled.message || ''}`);
    }
    sigs.post_epoch = settled.signature;
    console.log(`정산 구간 ${settled.epoch} 서명 ${settled.signature}`);

    const proof = await fetch(`${base}/proof/${encodeURIComponent(anonId)}`).then((r) => r.json());
    if (!proof.proof || proof.epoch !== settled.epoch) {
      throw new Error(`증명이 최근 구간과 다릅니다. ${JSON.stringify(proof)}`);
    }

    const claimer = Keypair.generate();
    const beforeUser = await connection.getBalance(claimer.publicKey, 'confirmed');
    const chainBefore = await fetch(`${base}/chain`).then((r) => r.json());
    const settlerPk = new PublicKey(chainBefore.params.settler);
    const beforeSettler = await connection.getBalance(settlerPk, 'confirmed');
    console.log(`사용자 지갑 ${claimer.publicKey.toBase58()} 잔액 ${beforeUser}`);
    const claimBody = await post(base, '/claim-tx', {
      anonId,
      wallet: claimer.publicKey.toBase58(),
    });
    if (claimBody.feePayer !== settlerPk.toBase58()) {
      throw new Error(`수수료 지불자가 정산 키가 아닙니다. ${claimBody.feePayer}`);
    }
    const payerAccount = claimBody.accounts.find((row) => row.name === 'payer');
    if (!payerAccount || payerAccount.pubkey !== settlerPk.toBase58()) {
      throw new Error('청구 계정에 정산 키 payer 가 없습니다');
    }
    const tx = Transaction.from(Buffer.from(claimBody.tx, 'base64'));
    if (tx.signatures.some((s) => s.signature)) throw new Error('서버가 청구 거래에 서명했습니다');
    tx.partialSign(claimer);
    const partial = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
    const submitted = await post(base, '/claim-submit', { tx: partial });
    sigs.claim = submitted.signature;
    console.log(`청구 서명 ${sigs.claim}`);

    const afterUser = await connection.getBalance(claimer.publicKey, 'confirmed');
    const afterSettler = await connection.getBalance(settlerPk, 'confirmed');
    if (beforeUser !== 0 || afterUser !== beforeUser) {
      throw new Error(`사용자 잔액이 그대로가 아닙니다. 전 ${beforeUser} 후 ${afterUser}`);
    }
    if (afterSettler >= beforeSettler) {
      throw new Error(`정산 키 잔액이 줄지 않았습니다. 전 ${beforeSettler} 후 ${afterSettler}`);
    }
    console.log(`정산 키 잔액 ${beforeSettler} → ${afterSettler} (차이 ${beforeSettler - afterSettler})`);

    const chainTx = await fetchTx(connection, sigs.claim);
    const keys = chainTx.transaction.message.accountKeys || chainTx.transaction.message.staticAccountKeys;
    const first = keys[0];
    const firstKey = typeof first === 'string' ? first : first.toBase58();
    if (firstKey !== settlerPk.toBase58()) {
      throw new Error(`체인 거래의 수수료 지불자가 정산 키가 아닙니다. ${firstKey}`);
    }

    const hash = anonHash(anonId);
    const record = decodeClaim((await readAccount(connection, claimPda(proof.epoch, hash)[0])).data);
    if (record.claimer.toBase58() !== claimer.publicKey.toBase58()) {
      throw new Error('ClaimRecord 의 claimer 가 사용자 지갑과 다릅니다');
    }
    if (record.amount !== BigInt(proof.amount)) throw new Error('ClaimRecord 금액이 증명과 다릅니다');
    if (!record.anonHash.equals(hash)) throw new Error('ClaimRecord 해시가 다릅니다');

    const againBody = await post(base, '/claim-tx', {
      anonId,
      wallet: claimer.publicKey.toBase58(),
    });
    const again = Transaction.from(Buffer.from(againBody.tx, 'base64'));
    again.partialSign(claimer);
    const againRaw = again.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
    let rejected = '';
    try {
      await post(base, '/claim-submit', { tx: againRaw });
      throw new Error('재청구가 통과했습니다');
    } catch (err) {
      rejected = errorText(err);
      if (!rejected.includes('already in use')) throw err;
    }

    const chain = await fetch(`${base}/chain`).then((r) => r.json());
    const lines = [
      '# 로컬 테스트넷 청구 흐름',
      '',
      '상태: 통과',
      `시각: ${new Date().toISOString()}`,
      `RPC: ${state.rpc}`,
      `프로그램: ${state.programId}`,
      `구간: ${settled.epoch}`,
      `머클 루트: ${settled.root}`,
      `사용자 몫(전): ${proof.amount}`,
      `익명 해시: ${proof.anonHash}`,
      `사용자 지갑: ${claimer.publicKey.toBase58()}`,
      `사용자 잔액: ${beforeUser} → ${afterUser} (0 SOL, 변동 없음)`,
      `정산 키: ${settlerPk.toBase58()}`,
      `정산 키 잔액: ${beforeSettler} → ${afterSettler}`,
      `ClaimRecord 청구자: ${record.claimer.toBase58()}`,
      `ClaimRecord 금액: ${record.amount}`,
      '',
      '## 체인에서 읽은 Params',
      `- 분배 bps: ${chain.params.userBps} / ${chain.params.providerBps} / ${chain.params.opsBps}`,
      `- 하루 상한: ${chain.params.dailyCap}`,
      `- 정산 키: ${chain.params.settler}`,
      '',
      '## 서명',
      `- post_epoch: ${sigs.post_epoch}`,
      `  ${explorerTxUrl(sigs.post_epoch, 'localnet', state.rpc)}`,
      `- claim: ${sigs.claim}`,
      `  ${explorerTxUrl(sigs.claim, 'localnet', state.rpc)}`,
      '- 같은 구간·해시 재청구: 거부됨 (already in use)',
      '',
      '## 재청구 오류',
      '```',
      rejected.split('\n').slice(0, 8).join('\n'),
      '```',
      '',
    ];
    const out = join(root, 'LOCALNET_FLOW.md');
    writeFileSync(out, lines.join('\n'));
    console.log(`통과. ${out}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error(errorText(err));
  process.exit(1);
});
