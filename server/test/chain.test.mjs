import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const requireSolana = createRequire(fileURLToPath(new URL('../../solana/package.json', import.meta.url)));
const { Keypair, Transaction } = requireSolana('@solana/web3.js');
import { PROGRAM_ID } from '../../solana/lib/program.mjs';
import { buildUnsignedClaimTx } from '../../solana/lib/claim-tx.mjs';
import { explorerTxUrl } from '../../solana/lib/cluster.mjs';
import { buildMemo, fakeBlockhash } from '../../solana/settle.mjs';
import { anonHash, toHex } from '../src/merkle.mjs';
import { boot, impression, post } from './helpers.mjs';

function chainStub() {
  const blockhash = fakeBlockhash();
  const settler = Keypair.generate();
  return {
    blockhash,
    settler,
    api: {
      config: {
        cluster: 'localnet',
        rpc: 'http://127.0.0.1:18899',
        programId: PROGRAM_ID.toBase58(),
      },
      settlerPublicKey() {
        return settler.publicKey.toBase58();
      },
      async blockhash() {
        return { blockhash, lastValidBlockHeight: 42 };
      },
      async read() {
        return {
          ok: true,
          cluster: 'localnet',
          rpc: 'http://127.0.0.1:18899',
          programId: PROGRAM_ID.toBase58(),
          params: {
            userBps: 6000,
            providerBps: 2000,
            opsBps: 2000,
            dailyCap: 300,
            authority: 'AUTH',
            settler: settler.publicKey.toBase58(),
            address: 'PARAMS',
          },
          proposals: [],
        };
      },
      buildClaimTx(args) {
        return buildUnsignedClaimTx(args);
      },
      async submitClaim(txBase64) {
        const tx = Transaction.from(Buffer.from(txBase64, 'base64'));
        if (!tx.feePayer.equals(settler.publicKey)) {
          throw Object.assign(new Error('수수료 지불자가 정산 키가 아닙니다'), { status: 400 });
        }
        if (tx.signatures[0].signature) {
          throw Object.assign(new Error('서버가 받기 전에 정산 키가 서명했습니다'), { status: 400 });
        }
        const user = tx.signatures.find((row) => row.signature && !row.publicKey.equals(settler.publicKey));
        if (!user) throw Object.assign(new Error('사용자 서명이 없습니다'), { status: 400 });
        return {
          ok: true,
          signature: 'SIGCLAIM',
          explorer: explorerTxUrl('SIGCLAIM', 'localnet', 'http://127.0.0.1:18899'),
        };
      },
    },
  };
}

test('증명·미서명 청구 거래·체인 조회·대시보드 링크', async () => {
  const stub = chainStub();
  const wallet = Keypair.generate();
  const app = await boot({
    chain: stub.api,
    async settle(input) {
      return {
        status: '기록됨',
        signature: 'SIG1',
        explorer: explorerTxUrl('SIG1', 'localnet', 'http://127.0.0.1:18899'),
        memo: buildMemo(input),
        pubkey: 'SETTLER',
        message: '로컬 테스트넷 프로그램 post_epoch 로 구간을 기록했습니다.',
      };
    },
  });
  try {
    const missing = await fetch(`${app.base}/proof/nobody`);
    assert.equal(missing.status, 404);

    assert.equal((await post(app.base, '/impressions', impression({ anonId: 'user-a' }))).status, 200);
    const first = await post(app.base, '/settle', {});
    assert.equal(first.json.status, '기록됨');
    assert.match(first.json.explorer, /cluster=custom&customUrl=http%3A%2F%2F127\.0\.0\.1%3A18899/);

    assert.equal((await post(app.base, '/impressions', impression({ anonId: 'user-b' }))).status, 200);
    const second = await post(app.base, '/settle', {});
    assert.equal(second.json.epoch, first.json.epoch + 1);

    const old = await fetch(`${app.base}/proof/user-a`);
    assert.equal(old.status, 404);

    const proofRes = await fetch(`${app.base}/proof/user-b`);
    const proof = await proofRes.json();
    assert.equal(proofRes.status, 200);
    assert.equal(proof.epoch, second.json.epoch);
    assert.equal(proof.programId, PROGRAM_ID.toBase58());
    assert.equal(proof.rpc, 'http://127.0.0.1:18899');
    assert.equal(proof.anonHash, toHex(anonHash('user-b')));
    assert.equal(typeof proof.amount, 'number');
    assert.ok(Array.isArray(proof.proof));

    const bad = await post(app.base, '/claim-tx', { anonId: 'user-b', wallet: 'nope' });
    assert.equal(bad.status, 400);

    const claim = await post(app.base, '/claim-tx', {
      anonId: 'user-b',
      wallet: wallet.publicKey.toBase58(),
    });
    assert.equal(claim.status, 200);
    assert.equal(claim.json.feePayer, stub.settler.publicKey.toBase58());
    assert.equal(claim.json.recentBlockhash, stub.blockhash);
    assert.equal(claim.json.accounts[0].name, 'claimer');
    assert.equal(claim.json.accounts[0].isWritable, false);
    assert.equal(claim.json.accounts.find((row) => row.name === 'payer').pubkey, stub.settler.publicKey.toBase58());
    const tx = Transaction.from(Buffer.from(claim.json.tx, 'base64'));
    assert.equal(tx.feePayer.toBase58(), stub.settler.publicKey.toBase58());
    assert.equal(tx.signatures[0].signature, null);
    tx.partialSign(wallet);
    const partial = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
    const submitted = await post(app.base, '/claim-submit', { tx: partial });
    assert.equal(submitted.status, 200);
    assert.equal(submitted.json.signature, 'SIGCLAIM');
    const missingTx = await post(app.base, '/claim-submit', {});
    assert.equal(missingTx.status, 400);

    const chain = await fetch(`${app.base}/chain`).then((r) => r.json());
    assert.equal(chain.params.userBps, 6000);
    assert.equal(chain.params.dailyCap, 300);
    assert.equal(chain.programId, PROGRAM_ID.toBase58());

    const html = await fetch(`${app.base}/dashboard`).then((r) => r.text());
    assert.match(html, /테스트넷 탐색기/);
    assert.match(html, /6000/);
    assert.match(html, new RegExp(PROGRAM_ID.toBase58()));
    assert.match(html, /체인 상태/);
  } finally {
    await app.close();
  }
});
