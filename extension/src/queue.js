export const RECENT_MS = 10 * 60 * 1000;

const KEYS = ['anonId', 'campaignId', 'surface', 'kind', 'ts', 'nonce'];

export function impressionBody(input) {
  if (!input || typeof input !== 'object') throw new Error('body');
  const anonId = String(input.anonId || '');
  const campaignId = String(input.campaignId || '');
  const { surface, kind } = input;
  const { ts } = input;
  const nonce = String(input.nonce || '');
  if (!anonId || anonId.length > 80) throw new Error('anon');
  if (!campaignId || campaignId.length > 80) throw new Error('campaign');
  if (surface !== 'web' && surface !== 'cli') throw new Error('surface');
  if (kind !== 'view' && kind !== 'click') throw new Error('kind');
  if (typeof ts !== 'number' || !Number.isFinite(ts)) throw new Error('ts');
  if (!nonce || nonce.length > 80) throw new Error('nonce');
  return { anonId, campaignId, surface, kind, ts, nonce };
}

export function impressionKeys() {
  return [...KEYS];
}

export function enqueue(queue, item) {
  const body = impressionBody(item?.body);
  const attempts = Number(item?.attempts) || 0;
  const list = Array.isArray(queue) ? queue : [];
  if (list.some((q) => q.body?.nonce === body.nonce)) return list;
  return [...list, { body, attempts }].slice(-100);
}

export function normalizeQueue(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    try {
      out.push({
        body: impressionBody(item?.body || item),
        attempts: Number(item?.attempts) || 0,
      });
    } catch {
      // 깨진 항목은 버린다.
    }
  }
  return out.slice(-100);
}

export function decideRetry(status) {
  if (status >= 200 && status < 300) return 'done';
  if (status === 409) return 'done';
  if (status === 400 || status === 403 || status === 422) return 'drop';
  return 'retry';
}

export function applyDecision(queue, nonce, decision) {
  const list = Array.isArray(queue) ? queue : [];
  if (decision === 'retry') {
    return list.map((item) => (
      item.body?.nonce === nonce ? { ...item, attempts: item.attempts + 1 } : item
    ));
  }
  return list.filter((item) => item.body?.nonce !== nonce);
}

export function normalizeHistory(raw, now = Date.now()) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((h) => h && typeof h.campaignId === 'string' && h.campaignId
      && typeof h.ts === 'number' && now - h.ts < RECENT_MS && now - h.ts >= 0)
    .slice(-50);
}

export function safeHttpUrl(value) {
  try {
    const u = new URL(String(value));
    if (u.username || u.password) return null;
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.href;
  } catch {
    return null;
  }
}
