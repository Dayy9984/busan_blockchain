import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { leafHash, verifyProof } from '../src/merkle.mjs';
import { buildMemo, fakeBlockhash, recordSettlement } from '../../solana/settle.mjs';
import { boot, impression, post } from './helpers.mjs';

test('POST /settle 드라이런은 루트와 분배 합계를 내고 장부를 닫지 않는다', async () => {
  const app = await boot();
  try {
    const a = await post(app.base, '/impressions', impression({ anonId: 'user-a' }));
    const b = await post(app.base, '/impressions', impression({
      anonId: 'user-b',
      campaignId: 'c_cloud',
      kind: 'click',
    }));
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    const first = await post(app.base, '/settle', { dryRun: true });
    const second = await post(app.base, '/settle?dryRun=1', {});
    assert.equal(first.status, 200);
    assert.equal(first.json.status, 'dry_run');
    assert.equal(first.json.signature, null);
    assert.equal(first.json.epoch, second.json.epoch);
    assert.equal(first.json.root, second.json.root);
    assert.match(first.json.memo, /^jamkkan:v1:epoch=\d+:root=[0-9a-f]{64}:u=\d+:p=\d+:o=\d+$/);
    assert.equal(first.json.memo, buildMemo({
      epoch: first.json.epoch,
      root: first.json.root,
      user: first.json.totals.userJeon,
      provider: first.json.totals.providerJeon,
      ops: first.json.totals.opsJeon,
    }));
    const t = first.json.totals;
    assert.equal(t.userJeon + t.providerJeon + t.opsJeon, t.grossJeon);
    assert.equal(t.user, a.json.points + b.json.points);
    for (const proof of first.json.proofs) {
      const leaf = leafHash(proof.anonId, first.json.epoch, proof.points);
      const siblings = proof.siblings.map((hex) => Buffer.from(hex, 'hex'));
      assert.equal(verifyProof(leaf, siblings, Buffer.from(first.json.root, 'hex')), true);
    }
    const epochs = await fetch(`${app.base}/epochs`).then((r) => r.json());
    assert.deepEqual(epochs, []);
    const again = await post(app.base, '/impressions', impression({ anonId: 'user-a' }));
    assert.equal(again.status, 200);
  } finally {
    await app.close();
  }
});

test('에어드롭 실패는 기록 보류로 저장되고 다음 /settle 이 같은 구간을 다시 낸다', async () => {
  let calls = 0;
  const seen = [];
  const app = await boot({
    async settle(input) {
      calls += 1;
      seen.push(input);
      if (calls === 1) {
        return {
          status: '기록 보류',
          signature: null,
          explorer: null,
          memo: buildMemo(input),
          pubkey: 'PUBKEY',
          message: 'devnet 에어드롭에 실패했습니다. 정산 키 PUBKEY에 devnet SOL을 넣으세요.',
        };
      }
      return {
        status: '기록됨',
        signature: 'SIGSIG',
        explorer: 'https://explorer.solana.com/tx/SIGSIG?cluster=devnet',
        memo: buildMemo(input),
        pubkey: 'PUBKEY',
        message: 'devnet 메모 거래에 정산 루트를 기록했습니다.',
      };
    },
  });
  try {
    assert.equal((await post(app.base, '/impressions', impression())).status, 200);
    const held = await post(app.base, '/settle', {});
    assert.equal(held.status, 200);
    assert.equal(held.json.status, '기록 보류');
    assert.match(held.json.message, /에어드롭/);
    const listed = await fetch(`${app.base}/epochs`).then((r) => r.json());
    assert.equal(listed.length, 1);
    assert.equal(listed[0].status, '기록 보류');
    const page = await fetch(`${app.base}/dashboard`).then((r) => r.text());
    assert.match(page, /기록 보류/);
    assert.match(page, /기타/);
    const again = await post(app.base, '/settle', {});
    assert.equal(again.json.status, '기록됨');
    assert.equal(again.json.epoch, held.json.epoch);
    assert.equal(again.json.root, held.json.root);
    assert.equal(seen[1].epoch, seen[0].epoch);
    assert.equal(seen[1].root, seen[0].root);
    const finalList = await fetch(`${app.base}/epochs`).then((r) => r.json());
    assert.equal(finalList.length, 1);
    assert.equal(finalList[0].signature, 'SIGSIG');
    assert.match(finalList[0].explorer, /cluster=devnet/);
  } finally {
    await app.close();
  }
});

test('정산 모듈은 드라이런과 메인넷 거절, 에어드롭 실패를 네트워크 없이 처리한다', async () => {
  const dry = await recordSettlement({ epoch: 4, root: 'ab', user: 3, provider: 1, ops: 1, dryRun: true });
  assert.equal(dry.status, 'dry_run');
  assert.equal(dry.signature, null);
  assert.equal(dry.memo, 'jamkkan:v1:epoch=4:root=ab:u=3:p=1:o=1');

  const mainnet = await recordSettlement({
    epoch: 1,
    root: 'aa',
    user: 1,
    provider: 1,
    ops: 1,
    rpc: 'https://api.mainnet-beta.solana.com',
  });
  assert.equal(mainnet.status, '기록 보류');
  assert.match(mainnet.message, /devnet/);

  const dir = await mkdtemp(join(tmpdir(), 'jamkkan-key-'));
  try {
    const held = await recordSettlement({
      epoch: 2,
      root: 'cc',
      user: 9,
      provider: 3,
      ops: 3,
      keypairPath: join(dir, 'settler.json'),
      connection: {
        async getBalance() { return 0; },
        async requestAirdrop() { throw new Error('airdrop limit'); },
      },
    });
    assert.equal(held.status, '기록 보류');
    assert.match(held.message, /에어드롭/);
    assert.match(held.pubkey, /^[1-9A-HJ-NP-Za-km-z]+$/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('잔액이 있으면 메모 거래를 만들어 서명을 돌려준다', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jamkkan-key-'));
  const blockhash = fakeBlockhash();
  let raw = null;
  try {
    const recorded = await recordSettlement({
      epoch: 8,
      root: 'dd',
      user: 60,
      provider: 20,
      ops: 20,
      keypairPath: join(dir, 'settler.json'),
      connection: {
        async getBalance() { return 1_000_000; },
        async getLatestBlockhash() {
          return { blockhash, lastValidBlockHeight: 100 };
        },
        async sendRawTransaction(buf) {
          raw = Buffer.from(buf);
          return 'FAKESIG';
        },
        async confirmTransaction() {
          return { value: { err: null } };
        },
      },
    });
    assert.equal(recorded.status, '기록됨');
    assert.equal(recorded.signature, 'FAKESIG');
    assert.equal(recorded.explorer, 'https://explorer.solana.com/tx/FAKESIG?cluster=devnet');
    assert.ok(raw.length > 64);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
