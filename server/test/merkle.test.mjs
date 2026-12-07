import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { buildMerkle, hashPair, leafHash, sha256, toHex, verifyProof } from '../src/merkle.mjs';

function manualLeaf(anonId, epoch, points) {
  const inner = createHash('sha256').update(Buffer.from(anonId, 'utf8')).digest();
  const epochBuf = Buffer.alloc(8);
  const pointsBuf = Buffer.alloc(8);
  epochBuf.writeBigUInt64BE(BigInt(epoch));
  pointsBuf.writeBigUInt64BE(BigInt(points));
  return createHash('sha256').update(Buffer.concat([inner, epochBuf, pointsBuf])).digest();
}

test('잎은 sha256(sha256(anonId) || epoch || points) 이고 원문 식별자가 없다', () => {
  const anonId = 'this-anon-id-must-stay-off-the-leaf';
  const leaf = leafHash(anonId, 7, 600);
  assert.deepEqual(leaf, manualLeaf(anonId, 7, 600));
  assert.equal(leaf.includes(Buffer.from(anonId)), false);
  assert.equal(toHex(leafHash(anonId, 7, 600)), toHex(leaf));
});

test('쌍 해시는 순서를 정렬한다', () => {
  const a = sha256(Buffer.from('a'));
  const b = sha256(Buffer.from('b'));
  assert.deepEqual(hashPair(a, b), hashPair(b, a));
  const [l, r] = Buffer.compare(a, b) <= 0 ? [a, b] : [b, a];
  assert.deepEqual(hashPair(a, b), sha256(Buffer.concat([l, r])));
});

test('모든 잎의 증명이 루트와 맞고 위조는 거절된다', () => {
  for (const size of [1, 2, 3, 4, 5, 7, 8, 9]) {
    const balances = Array.from({ length: size }, (_, i) => ({ anonId: `user-${i}`, points: (i + 1) * 100 }));
    const { root, leaves, proofs } = buildMerkle(3, balances);
    assert.equal(root.length, 32);
    for (let i = 0; i < leaves.length; i += 1) {
      assert.equal(verifyProof(leaves[i].hash, proofs[i], root), true);
      const flipped = Buffer.from(proofs[i][0] || root);
      flipped[0] ^= 0xff;
      const bad = proofs[i].length ? [flipped, ...proofs[i].slice(1)] : [flipped];
      assert.equal(verifyProof(leaves[i].hash, bad, root), false);
    }
    const other = buildMerkle(3, balances.map((b) => ({ ...b, points: b.points + 1 })));
    assert.notEqual(toHex(other.root), toHex(root));
  }
});

test('빈 구간 루트는 고정이다', () => {
  const { root, proofs } = buildMerkle(1, []);
  assert.deepEqual(root, sha256(Buffer.alloc(0)));
  assert.equal(proofs.length, 0);
});
