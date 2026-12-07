import { anonHash, toHex } from './merkle.mjs';

export function latestProofFor(state, anonId) {
  const confirmed = state.epochs.filter((e) => e.status === '기록됨' && e.signature);
  if (!confirmed.length) {
    return { status: 404, error: '확정된 구간이 없습니다' };
  }
  const epoch = confirmed.reduce((a, b) => (a.epoch >= b.epoch ? a : b));
  const row = (epoch.proofs || []).find((p) => p.anonId === anonId);
  if (!row) {
    return { status: 404, error: '최근 확정 구간에 이 식별자의 몫이 없습니다' };
  }
  return {
    status: 200,
    body: {
      epoch: epoch.epoch,
      amount: row.points,
      anonHash: toHex(anonHash(anonId)),
      proof: row.siblings,
    },
  };
}
