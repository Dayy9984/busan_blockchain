import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMerkle, toHex } from '../../server/src/merkle.mjs';
import { requiredLamports } from '../lib/rent.mjs';
import {
  assertAllowedRpc,
  parseMemo,
  recomputeFromState,
  verdict,
} from '../lib/verify-core.mjs';

test('장부 이벤트로 루트와 합계를 다시 계산한다', () => {
  const epoch = 4;
  const balances = [
    { anonId: 'a', points: 600 },
    { anonId: 'b', points: 150 },
  ];
  const root = toHex(buildMerkle(epoch, balances).root);
  const state = {
    events: [
      { anonId: 'a', epoch, userJeon: 600, providerJeon: 200, opsJeon: 200 },
      { anonId: 'b', epoch, userJeon: 100, providerJeon: 0, opsJeon: 50 },
      { anonId: 'b', epoch, userJeon: 50, providerJeon: 40, opsJeon: 0 },
      { anonId: 'other', epoch: 3, userJeon: 9, providerJeon: 9, opsJeon: 9 },
    ],
    epochs: [],
  };
  const computed = recomputeFromState(state, epoch);
  assert.equal(computed.root, root);
  assert.equal(computed.user, 750);
  assert.equal(computed.provider, 240);
  assert.equal(computed.ops, 250);
  const memo = parseMemo(`jamkkan:v1:epoch=${epoch}:root=${root}:u=750:p=240:o=250`);
  assert.equal(verdict(memo, computed), true);
  assert.equal(verdict({ ...memo, u: 1 }, computed), false);
});

test('이벤트가 없으면 증명의 잎으로 루트를 다시 계산한다', () => {
  const epoch = 2;
  const balances = [{ anonId: 'only', points: 10 }];
  const root = toHex(buildMerkle(epoch, balances).root);
  const computed = recomputeFromState({
    events: [],
    epochs: [{
      epoch,
      proofs: [{ anonId: 'only', points: 10, siblings: [] }],
      totals: { userJeon: 10, providerJeon: 3, opsJeon: 3 },
    }],
  }, epoch);
  assert.equal(computed.root, root);
  assert.equal(computed.user, 10);
  assert.equal(computed.provider, 3);
});

test('메모 형식이 아니면 null, 메인넷 주소는 거부', () => {
  assert.equal(parseMemo('jamkkan:v1:epoch=1:root=aa:u=1:p=1:o=1:extra'), null);
  assert.equal(parseMemo('nope'), null);
  assert.throws(() => assertAllowedRpc('https://api.mainnet-beta.solana.com'), /메인넷/);
  assert.doesNotThrow(() => assertAllowedRpc('https://api.devnet.solana.com'));
  assert.doesNotThrow(() => assertAllowedRpc('http://127.0.0.1:8899'));
});

test('필요 람포트는 항목 합이다', () => {
  assert.equal(requiredLamports({
    buffer: 5, programData: 7, programAccount: 1, params: 2, registry: 3, epoch: 4, fees: 10,
  }), 32);
});
