import { existsSync, readFileSync } from 'node:fs';
import { buildMerkle, toHex } from '../../server/src/merkle.mjs';

export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const MEMO_RE = /^jamkkan:v1:epoch=(\d+):root=([0-9a-fA-F]+):u=(\d+):p=(\d+):o=(\d+)$/;

export function assertAllowedRpc(url) {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error('RPC 주소가 올바르지 않습니다');
  }
  if (host.includes('mainnet')) throw new Error('메인넷은 거부했습니다');
}

export function parseMemo(text) {
  if (typeof text !== 'string') return null;
  const m = text.trim().match(MEMO_RE);
  if (!m) return null;
  return {
    epoch: Number(m[1]),
    root: m[2].toLowerCase(),
    u: Number(m[3]),
    p: Number(m[4]),
    o: Number(m[5]),
  };
}

export function loadLedger(file) {
  if (!existsSync(file)) return { nonces: [], events: [], daily: {}, epochs: [] };
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function latestEpoch(state) {
  const list = state?.epochs || [];
  if (list.length === 0) return null;
  return list.reduce((a, b) => (Number(a.epoch) > Number(b.epoch) ? a : b));
}

function balancesFromEvents(events) {
  const map = new Map();
  let user = 0;
  let provider = 0;
  let ops = 0;
  for (const e of events) {
    const points = Number(e.userJeon || 0);
    map.set(String(e.anonId), (map.get(String(e.anonId)) || 0) + points);
    user += points;
    provider += Number(e.providerJeon || 0);
    ops += Number(e.opsJeon || 0);
  }
  return {
    balances: [...map.entries()].map(([anonId, points]) => ({ anonId, points })),
    user,
    provider,
    ops,
  };
}

export function recomputeFromState(state, epoch) {
  const events = (state?.events || []).filter((e) => Number(e.epoch) === Number(epoch));
  const rec = (state?.epochs || []).find((e) => Number(e.epoch) === Number(epoch));
  let balances;
  let user;
  let provider;
  let ops;
  if (events.length > 0) {
    ({ balances, user, provider, ops } = balancesFromEvents(events));
  } else if (rec) {
    const proofs = Array.isArray(rec.proofs) ? rec.proofs : [];
    balances = proofs.map((x) => ({ anonId: String(x.anonId), points: Number(x.points) }));
    user = balances.reduce((sum, b) => sum + b.points, 0);
    if (proofs.length === 0) user = Number(rec.totals?.userJeon || 0);
    provider = Number(rec.totals?.providerJeon || 0);
    ops = Number(rec.totals?.opsJeon || 0);
  } else {
    return null;
  }
  const tree = buildMerkle(Number(epoch), balances);
  return { root: toHex(tree.root), user, provider, ops };
}

export function verdict(memo, computed) {
  if (!memo || !computed) return false;
  return computed.root === memo.root
    && computed.user === memo.u
    && computed.provider === memo.p
    && computed.ops === memo.o;
}

export function memoFromTransaction(tx) {
  const msg = tx?.transaction?.message;
  if (!msg) return null;
  const keys = msg.accountKeys || msg.staticAccountKeys || [];
  const ixs = msg.compiledInstructions || [];
  for (const ix of ixs) {
    const key = keys[ix.programIdIndex];
    const id = typeof key?.toBase58 === 'function' ? key.toBase58() : String(key ?? '');
    if (id !== MEMO_PROGRAM) continue;
    if (typeof ix.data === 'string') continue;
    return Buffer.from(ix.data).toString('utf8');
  }
  const logs = tx?.meta?.logMessages || [];
  for (const line of logs) {
    const m = String(line).match(/Memo \(len \d+\): "(.*)"\s*$/);
    if (m) return m[1];
  }
  return null;
}
