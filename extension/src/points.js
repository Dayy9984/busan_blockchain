import { userPoints } from '../lib/pickAd.js';

export { userPoints };

export const DAILY_CAP = 300;
export const HOLD_MS = 5000;
export const HOUR_MS = 60 * 60 * 1000;

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

export function kstDay(ts) {
  const d = new Date(Number(ts) + 9 * 60 * 60 * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function emptyLedger() {
  return { totalPoints: 0, byDay: {}, nonces: [], events: [] };
}

export function normalizeLedger(raw) {
  if (!raw || typeof raw !== 'object') return emptyLedger();
  const byDay = {};
  if (raw.byDay && typeof raw.byDay === 'object') {
    for (const [k, v] of Object.entries(raw.byDay)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k)) byDay[k] = round2(v) || 0;
    }
  }
  const nonces = Array.isArray(raw.nonces)
    ? raw.nonces.filter((x) => typeof x === 'string').slice(-400)
    : [];
  const events = Array.isArray(raw.events)
    ? raw.events
      .filter((e) => e && typeof e.ts === 'number' && (e.kind === 'view' || e.kind === 'click'))
      .slice(-200)
      .map((e) => ({
        nonce: String(e.nonce || ''),
        ts: e.ts,
        kind: e.kind,
        campaignId: String(e.campaignId || ''),
        points: round2(e.points) || 0,
      }))
    : [];
  return {
    totalPoints: round2(raw.totalPoints) || 0,
    byDay,
    nonces,
    events,
  };
}

function pruneDays(byDay, ts) {
  const cutoff = kstDay(ts - 14 * 24 * 60 * 60 * 1000);
  const out = {};
  for (const [k, v] of Object.entries(byDay)) {
    if (k >= cutoff) out[k] = v;
  }
  return out;
}

export function credit(ledger, entry, cap = DAILY_CAP) {
  const base = normalizeLedger(ledger);
  const nonce = String(entry?.nonce || '');
  if (!nonce) return { ledger: base, accepted: false, awarded: 0, reason: 'nonce' };
  if (base.nonces.includes(nonce)) {
    return { ledger: base, accepted: false, awarded: 0, reason: 'duplicate' };
  }
  const points = round2(entry?.points);
  if (!(points > 0)) return { ledger: base, accepted: false, awarded: 0, reason: 'zero' };
  const day = kstDay(entry.ts);
  const today = round2(base.byDay[day] || 0);
  const room = round2(cap - today);
  if (!(room > 0)) return { ledger: base, accepted: false, awarded: 0, reason: 'cap' };
  const awarded = round2(Math.min(room, points));
  const next = {
    totalPoints: round2(base.totalPoints + awarded),
    byDay: pruneDays({ ...base.byDay, [day]: round2(today + awarded) }, entry.ts),
    nonces: [...base.nonces, nonce].slice(-400),
    events: [...base.events, {
      nonce,
      ts: entry.ts,
      kind: entry.kind === 'click' ? 'click' : 'view',
      campaignId: String(entry.campaignId || ''),
      points: awarded,
    }].slice(-200),
  };
  return { ledger: next, accepted: true, awarded, reason: 'ok' };
}

export function pointsOn(ledger, ts) {
  const base = normalizeLedger(ledger);
  return round2(base.byDay[kstDay(ts)] || 0);
}

export function viewEligible({ panelVisible, generating, shownAt, credited, now }) {
  if (!panelVisible || !generating || credited) return false;
  if (typeof shownAt !== 'number' || typeof now !== 'number') return false;
  return now - shownAt >= HOLD_MS;
}

export function canStartView(ledger, prefs, now) {
  const base = normalizeLedger(ledger);
  const today = round2(base.byDay[kstDay(now)] || 0);
  if (today >= DAILY_CAP) return { ok: false, reason: 'cap' };
  const max = Number(prefs?.maxPerHour);
  const limit = Number.isFinite(max) ? max : 0;
  const n = base.events.filter((e) => e.kind === 'view' && now - e.ts < HOUR_MS && now - e.ts >= 0).length;
  if (n >= limit) return { ok: false, reason: 'hour' };
  return { ok: true };
}
