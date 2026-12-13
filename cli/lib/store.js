// ~/.jamkkan 로컬 장부. 프롬프트 원문 키는 저장하지 않는다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_SERVER = 'http://localhost:47800';
export const DAILY_CAP = 300;

export function jamkkanDir(home) {
  return path.join(home, '.jamkkan');
}

export function configPath(home) {
  return path.join(jamkkanDir(home), 'config.json');
}

export function statePath(home) {
  return path.join(jamkkanDir(home), 'state.json');
}

export function queuePath(home) {
  return path.join(jamkkanDir(home), 'queue.jsonl');
}

export function ledgerPath(home) {
  return path.join(jamkkanDir(home), 'ledger.json');
}

export function adsCachePath(home) {
  return path.join(jamkkanDir(home), 'ads.cache.json');
}

export function claudeDir(home) {
  return path.join(home, '.claude');
}

export function claudeSettingsPath(home) {
  return path.join(claudeDir(home), 'settings.json');
}

export function localDay(now = Date.now()) {
  const d = new Date(now);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const floor = Number(src.floor);
  const maxPerHour = Number(src.maxPerHour);
  const blocked = Array.isArray(src.blocked) ? src.blocked.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : [];
  return {
    server: typeof src.server === 'string' && src.server.trim() ? src.server.trim() : DEFAULT_SERVER,
    floor: Number.isFinite(floor) && floor >= 0 ? floor : 0,
    blocked,
    anonId: typeof src.anonId === 'string' && src.anonId.trim() ? src.anonId.trim() : crypto.randomUUID(),
    maxPerHour: Number.isInteger(maxPerHour) && maxPerHour > 0 ? maxPerHour : 30,
  };
}

export function loadConfig(home) {
  const file = configPath(home);
  const raw = readJson(file) || {};
  const next = normalizeConfig(raw);
  if (JSON.stringify(raw) !== JSON.stringify(next)) writeJson(file, next);
  return next;
}

export function saveConfig(home, patch) {
  const cur = loadConfig(home);
  const next = normalizeConfig({ ...cur, ...patch, anonId: cur.anonId });
  writeJson(configPath(home), next);
  return next;
}

export function emptyState() {
  return { thinking: false, category: 'general', since: 0, projectLang: null, ad: null, viewReported: false };
}

function safeHttpUrl(url) {
  try {
    const parsed = new URL(String(url || ''));
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
  } catch {
    return '';
  }
  return '';
}

export function normalizeState(state) {
  const src = state && typeof state === 'object' ? state : {};
  const adSrc = src.ad && typeof src.ad === 'object' ? src.ad : null;
  const url = adSrc ? safeHttpUrl(adSrc.url) : '';
  const ad = adSrc && adSrc.id && url ? {
    id: String(adSrc.id),
    advertiser: String(adSrc.advertiser || '').replace(/[\u0000-\u001f\u007f]/g, ''),
    title: String(adSrc.title || '').replace(/[\u0000-\u001f\u007f]/g, ''),
    url,
    cpmKrw: Number(adSrc.cpmKrw) || 0,
    bidCpmKrw: Number(adSrc.bidCpmKrw) || 0,
    clearCpmKrw: Number(adSrc.clearCpmKrw) || 0,
    cpcKrw: Number(adSrc.cpcKrw) || 0,
  } : null;
  return {
    thinking: Boolean(src.thinking),
    category: typeof src.category === 'string' && src.category ? src.category : 'general',
    since: Number(src.since) || 0,
    projectLang: src.projectLang ? String(src.projectLang) : null,
    ad,
    viewReported: Boolean(src.viewReported),
  };
}

export function loadState(home) {
  const raw = readJson(statePath(home));
  if (!raw || typeof raw !== 'object') return emptyState();
  return normalizeState(raw);
}

export function saveState(home, state) {
  const clean = normalizeState(state);
  writeJson(statePath(home), clean);
  return clean;
}

function cleanHistory(items) {
  if (!Array.isArray(items)) return [];
  return items.slice(-200).map((h) => ({
    campaignId: String(h?.campaignId || ''),
    kind: h?.kind === 'click' ? 'click' : 'view',
    ts: Number(h?.ts) || 0,
    points: round2(h?.points),
  })).filter((h) => h.campaignId);
}

export function emptyLedger(now = Date.now()) {
  return { today: localDay(now), todayPoints: 0, totalPoints: 0, history: [] };
}

export function loadLedger(home, now = Date.now()) {
  const raw = readJson(ledgerPath(home));
  if (!raw || typeof raw !== 'object') return emptyLedger(now);
  return {
    today: typeof raw.today === 'string' ? raw.today : localDay(now),
    todayPoints: round2(raw.todayPoints),
    totalPoints: round2(raw.totalPoints),
    history: cleanHistory(raw.history),
  };
}

export function saveLedger(home, ledger) {
  const next = {
    today: String(ledger.today || localDay()),
    todayPoints: round2(ledger.todayPoints),
    totalPoints: round2(ledger.totalPoints),
    history: cleanHistory(ledger.history),
  };
  writeJson(ledgerPath(home), next);
  return next;
}

export function todayPoints(ledger, now = Date.now()) {
  if (!ledger || ledger.today !== localDay(now)) return 0;
  return round2(ledger.todayPoints);
}

export function readQueue(home) {
  let raw = '';
  try {
    raw = fs.readFileSync(queuePath(home), 'utf8');
  } catch {
    return [];
  }
  const out = [];
  for (const line of raw.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    try {
      const row = JSON.parse(t);
      if (row && typeof row === 'object') out.push(row);
    } catch {
      // 깨진 줄은 건너뛴다.
    }
  }
  return out;
}

export function writeQueue(home, rows) {
  const file = queuePath(home);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body = rows.map((r) => JSON.stringify(r)).join('\n');
  fs.writeFileSync(file, body ? `${body}\n` : '');
}

export function impressionBody(row) {
  return {
    anonId: String(row.anonId || ''),
    campaignId: String(row.campaignId || ''),
    surface: 'cli',
    kind: row.kind === 'click' ? 'click' : 'view',
    ts: Number(row.ts) || Date.now(),
    nonce: String(row.nonce || crypto.randomUUID()),
  };
}
