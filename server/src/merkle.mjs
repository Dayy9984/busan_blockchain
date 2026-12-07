import { createHash } from 'node:crypto';

// 잎 = sha256( sha256(anonId) || epoch(u64 BE) || points(u64 BE) )
// points 는 사용자 몫의 전(0.01원). 원문 anonId 는 잎과 거래에 넣지 않는다.
// 부모 = sha256(정렬된 두 자식). 홀수 노드는 그대로 올린다.

export function sha256(buf) {
  return createHash('sha256').update(buf).digest();
}

function u64be(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('u64 범위를 벗어났습니다');
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(n));
  return b;
}

export function anonHash(anonId) {
  return sha256(Buffer.from(String(anonId), 'utf8'));
}

export function leafHash(anonId, epoch, points) {
  return sha256(Buffer.concat([anonHash(anonId), u64be(Number(epoch)), u64be(Number(points))]));
}

export function hashPair(a, b) {
  const [l, r] = Buffer.compare(a, b) <= 0 ? [a, b] : [b, a];
  return sha256(Buffer.concat([l, r]));
}

export function toHex(buf) {
  return Buffer.from(buf).toString('hex');
}

export function buildMerkle(epoch, balances) {
  const leaves = balances
    .map((b) => ({
      anonId: String(b.anonId),
      points: b.points,
      hash: leafHash(b.anonId, epoch, b.points),
    }))
    .sort((x, y) => Buffer.compare(x.hash, y.hash) || (x.anonId < y.anonId ? -1 : 1));

  if (leaves.length === 0) {
    return { root: sha256(Buffer.alloc(0)), leaves, proofs: [] };
  }

  const layers = [leaves.map((l) => l.hash)];
  while (layers[layers.length - 1].length > 1) {
    const prev = layers[layers.length - 1];
    const next = [];
    for (let i = 0; i < prev.length; i += 2) {
      if (i + 1 >= prev.length) next.push(prev[i]);
      else next.push(hashPair(prev[i], prev[i + 1]));
    }
    layers.push(next);
  }

  const proofs = leaves.map((_, index) => proofAt(layers, index));
  return { root: layers[layers.length - 1][0], leaves, proofs };
}

export function proofAt(layers, index) {
  const siblings = [];
  let idx = index;
  for (let level = 0; level < layers.length - 1; level += 1) {
    const layer = layers[level];
    const pair = idx ^ 1;
    if (pair < layer.length) siblings.push(layer[pair]);
    idx = Math.floor(idx / 2);
  }
  return siblings;
}

export function verifyProof(leaf, siblings, root) {
  let cur = Buffer.from(leaf);
  for (const sib of siblings) cur = hashPair(cur, Buffer.from(sib));
  return cur.equals(Buffer.from(root));
}
