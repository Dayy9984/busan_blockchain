import { applyCap, DAILY_CAP_JEON, splitClick, splitView, won } from './points.mjs';
import { buildMerkle, toHex } from './merkle.mjs';

const KINDS = new Set(['view', 'click']);
const SURFACES = new Set(['web', 'cli']);

export function kstDay(ms) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

export function normalizeTs(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return null;
  const ms = n < 1e12 ? Math.round(n * 1000) : Math.round(n);
  return ms;
}

function text(v) {
  return typeof v === 'string' ? v.trim() : '';
}

function fail(status, error) {
  return { status, body: { ok: false, error } };
}

export function dayKey(day, anonId) {
  return `${day}\t${anonId}`;
}

export function recordImpression(state, ads, raw) {
  const anonId = text(raw.anonId);
  const campaignId = text(raw.campaignId);
  const surface = text(raw.surface);
  const kind = text(raw.kind);
  const nonce = text(raw.nonce);
  const ts = normalizeTs(raw.ts);
  if (!anonId || !campaignId || !surface || !kind || !nonce || ts == null) {
    return fail(400, '필수 값이 없습니다');
  }
  if (anonId.length > 128 || nonce.length > 128 || campaignId.length > 64) {
    return fail(400, '식별자가 너무 깁니다');
  }
  if (!KINDS.has(kind)) return fail(400, 'kind는 view 또는 click 입니다');
  if (!SURFACES.has(surface)) return fail(400, 'surface는 web 또는 cli 입니다');
  if (state.nonces.has(nonce)) return fail(409, '중복 nonce');

  const ad = ads.find((a) => a.id === campaignId);
  if (!ad) return fail(404, '알 수 없는 캠페인');
  const surfaces = ad.surfaces || ['web', 'cli'];
  if (!surfaces.includes(surface)) return fail(400, '이 캠페인은 해당 화면을 지원하지 않습니다');

  const full = kind === 'click' ? splitClick(ad) : splitView(ad);
  const day = kstDay(ts);
  const key = dayKey(day, anonId);
  const used = state.daily[key] || 0;
  const remaining = DAILY_CAP_JEON - used;
  if (full.userJeon > 0 && remaining <= 0) return fail(409, '하루 상한 300P에 도달했습니다');
  const split = applyCap(full, Math.max(0, remaining));
  if (split.reject) return fail(409, '하루 상한 300P에 도달했습니다');

  const event = {
    anonId,
    campaignId,
    surface,
    kind,
    ts,
    nonce,
    day,
    userJeon: split.userJeon,
    providerJeon: split.providerJeon,
    opsJeon: split.opsJeon,
    grossJeon: split.grossJeon,
    settled: false,
  };
  const nonces = new Set(state.nonces);
  nonces.add(nonce);
  const next = {
    ...state,
    nonces,
    daily: { ...state.daily, [key]: used + split.userJeon },
    events: [...state.events, event],
  };
  const today = next.daily[key];
  return {
    state: next,
    status: 200,
    body: {
      ok: true,
      points: won(split.userJeon),
      todayPoints: won(today),
      todayRemaining: won(DAILY_CAP_JEON - today),
      cap: 300,
      capped: Boolean(split.capped),
      split: {
        user: won(split.userJeon),
        provider: won(split.providerJeon),
        ops: won(split.opsJeon),
        gross: won(split.grossJeon),
      },
    },
  };
}

export function balanceOf(state, anonId, nowMs) {
  let life = 0;
  for (const e of state.events) if (e.anonId === anonId) life += e.userJeon;
  let spent = 0;
  for (const r of state.redemptions || []) if (r.anonId === anonId) spent += r.amountJeon;
  const today = state.daily[dayKey(kstDay(nowMs), anonId)] || 0;
  return {
    ok: true,
    anonId,
    points: won(life - spent),
    earnedPoints: won(life),
    todayPoints: won(today),
    todayRemaining: won(Math.max(0, DAILY_CAP_JEON - today)),
    cap: 300,
  };
}

export function publicTotals(t) {
  return {
    user: won(t.userJeon),
    provider: won(t.providerJeon),
    ops: won(t.opsJeon),
    gross: won(t.grossJeon),
    userJeon: t.userJeon,
    providerJeon: t.providerJeon,
    opsJeon: t.opsJeon,
    grossJeon: t.grossJeon,
    views: t.views,
    clicks: t.clicks,
  };
}

export function totalsOf(events) {
  const t = { userJeon: 0, providerJeon: 0, opsJeon: 0, grossJeon: 0, views: 0, clicks: 0 };
  for (const e of events) {
    t.userJeon += e.userJeon;
    t.providerJeon += e.providerJeon;
    t.opsJeon += e.opsJeon;
    t.grossJeon += e.grossJeon;
    if (e.kind === 'click') t.clicks += 1;
    else t.views += 1;
  }
  return t;
}

function userBalances(events) {
  const map = new Map();
  for (const e of events) map.set(e.anonId, (map.get(e.anonId) || 0) + e.userJeon);
  return [...map.entries()].map(([anonId, points]) => ({ anonId, points }));
}

export function publicEpoch(rec) {
  return {
    epoch: rec.epoch,
    root: rec.root,
    totals: rec.totals,
    signature: rec.signature,
    status: rec.status,
    explorer: rec.explorer,
    memo: rec.memo,
    message: rec.message,
    pubkey: rec.pubkey || null,
    ts: rec.ts,
  };
}

export function planEpoch(state, events) {
  const epoch = state.epochs.reduce((m, e) => Math.max(m, e.epoch), 0) + 1;
  const tree = buildMerkle(epoch, userBalances(events));
  const totals = publicTotals(totalsOf(events));
  const proofs = tree.leaves.map((leaf, i) => ({
    anonId: leaf.anonId,
    points: leaf.points,
    siblings: tree.proofs[i].map((s) => toHex(s)),
  }));
  return { epoch, root: toHex(tree.root), totals, proofs };
}
