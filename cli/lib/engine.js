// 프롬프트는 classify 입력으로만 쓰고 버린다. 상태·큐·서버 바디에 넣지 않는다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { classify, categoryName } from '../../shared/classify.js';
import { pickAd, userPoints } from '../../shared/pickAd.js';
import { applyAuction } from '../../shared/auction.js';
import { projectHint } from './project.js';
import { formatPoints, formatStatusLine } from './format.js';
import { fetchAds, fetchBalance, postImpression } from './net.js';
import {
  DAILY_CAP,
  adsCachePath,
  impressionBody,
  loadConfig,
  loadLedger,
  loadState,
  localDay,
  readJson,
  readQueue,
  round2,
  saveConfig,
  saveLedger,
  saveState,
  todayPoints,
  writeJson,
  writeQueue,
} from './store.js';

export const VIEW_MS = 5000;
export const DEMO_WAIT_MS = 6000;
export const DEMO_PROMPT = 'React 컴포넌트 tailwind로 레이아웃 고쳐줘';

const SAMPLE_ADS = JSON.parse(fs.readFileSync(new URL('../../shared/ads.sample.json', import.meta.url), 'utf8'));

function sampleAds() {
  return SAMPLE_ADS.map((ad) => ({ ...ad }));
}

export function resolveCategory(input) {
  const prompt = typeof input?.prompt === 'string' ? input.prompt : '';
  const cwd = typeof input?.cwd === 'string' && input.cwd
    ? input.cwd
    : (typeof input?.workspace?.current_dir === 'string' ? input.workspace.current_dir : process.cwd());
  const hint = projectHint(cwd);
  const projectLang = hint.langs[0] || null;
  const first = classify(prompt);
  if (first.score > 0) return { category: first.category, projectLang };
  if (hint.words.length) {
    const second = classify(hint.words.join(' '));
    if (second.score > 0) return { category: second.category, projectLang };
  }
  return { category: 'general', projectLang };
}

export async function loadAds(home, server) {
  const fresh = await fetchAds(server);
  if (fresh) {
    writeJson(adsCachePath(home), { ts: Date.now(), ads: fresh });
    return applyAuction(fresh);
  }
  const cached = readJson(adsCachePath(home));
  if (cached && Array.isArray(cached.ads)) return applyAuction(cached.ads);
  return applyAuction(sampleAds());
}

function hourCount(ledger, now) {
  return (ledger.history || []).filter((h) => now - h.ts < 60 * 60 * 1000).length;
}

function applyCredit(ledger, { campaignId, kind, points }, now) {
  const day = localDay(now);
  const current = ledger.today === day ? round2(ledger.todayPoints) : 0;
  const room = round2(DAILY_CAP - current);
  const got = round2(Math.min(points, Math.max(0, room)));
  if (got <= 0) return { ledger, got: 0 };
  return {
    got,
    ledger: {
      today: day,
      todayPoints: round2(current + got),
      totalPoints: round2((ledger.totalPoints || 0) + got),
      history: [...(ledger.history || []), { campaignId, kind, ts: now, points: got }],
    },
  };
}

export async function flushQueue(home, { limit = 10 } = {}) {
  const rows = readQueue(home);
  if (!rows.length) return { sent: 0, left: 0 };
  const cfg = loadConfig(home);
  const kept = [];
  let sent = 0;
  let stopped = false;
  for (const row of rows) {
    if (stopped || sent >= limit) {
      kept.push(impressionBody(row));
      continue;
    }
    const body = impressionBody(row);
    const result = await postImpression(cfg.server, body);
    if (result === 'down') {
      kept.push(body);
      stopped = true;
      continue;
    }
    if (result === 'ok' || result === 'dup') sent += 1;
  }
  writeQueue(home, kept);
  return { sent, left: kept.length };
}

export async function report(home, ad, kind, now = Date.now()) {
  const cfg = loadConfig(home);
  const ledger = loadLedger(home, now);
  if (hourCount(ledger, now) >= cfg.maxPerHour) return { points: 0, queued: false, capped: 'hour' };
  if (kind === 'click') {
    const recent = [...ledger.history].reverse().find((h) => h.kind === 'click' && h.campaignId === ad.id);
    if (recent && now - recent.ts < 10000) return { points: 0, queued: false, duplicate: true };
  }
  const priced = userPoints(ad, kind);
  const applied = applyCredit(ledger, { campaignId: ad.id, kind, points: priced }, now);
  if (applied.got <= 0) return { points: 0, queued: false, capped: 'day' };
  saveLedger(home, applied.ledger);
  const body = impressionBody({
    anonId: cfg.anonId,
    campaignId: ad.id,
    kind,
    ts: now,
    nonce: crypto.randomUUID(),
  });
  const result = await postImpression(cfg.server, body);
  if (result === 'down') {
    writeQueue(home, [...readQueue(home), body]);
    return { points: applied.got, queued: true, delivered: false };
  }
  return { points: applied.got, queued: false, delivered: result === 'ok' || result === 'dup' };
}

function slimAd(ad) {
  if (!ad) return null;
  return {
    id: ad.id,
    advertiser: ad.advertiser,
    title: ad.title,
    url: ad.url,
    cpmKrw: ad.cpmKrw,
    bidCpmKrw: ad.bidCpmKrw,
    clearCpmKrw: ad.auction?.clearCpmKrw,
    cpcKrw: ad.cpcKrw,
  };
}

export async function onPrompt(input, home, now = Date.now()) {
  const { category, projectLang } = resolveCategory(input || {});
  const cfg = loadConfig(home);
  const ledger = loadLedger(home, now);
  const ads = await loadAds(home, cfg.server);
  const history = (ledger.history || []).map((h) => ({ campaignId: h.campaignId, ts: h.ts }));
  const limited = hourCount(ledger, now) >= cfg.maxPerHour;
  const picked = limited ? null : pickAd(ads, category, {
    floorKrwPerView: cfg.floor,
    blockedCategories: cfg.blocked,
  }, history, 'cli', now);
  return saveState(home, {
    thinking: true,
    category,
    since: now,
    projectLang,
    ad: slimAd(picked),
    viewReported: false,
  });
}

export async function onStop(input, home, now = Date.now()) {
  const state = loadState(home);
  if (!state.thinking) return { points: 0, queued: false, elapsed: 0 };
  const elapsed = now - (state.since || now);
  let points = 0;
  let queued = false;
  if (state.ad && elapsed >= VIEW_MS && !state.viewReported) {
    const result = await report(home, state.ad, 'view', now);
    points = result.points;
    queued = result.queued;
  }
  saveState(home, { ...state, thinking: false, viewReported: true });
  const flushed = await flushQueue(home);
  if (flushed.sent > 0) queued = false;
  return { points, queued, elapsed };
}

export function renderStatus(home, now = Date.now()) {
  const state = loadState(home);
  const ledger = loadLedger(home, now);
  return formatStatusLine(state, todayPoints(ledger, now));
}

function safeHttp(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
  } catch {
    return null;
  }
  return null;
}

export function launchUrl(url) {
  const href = safeHttp(url);
  if (!href) return false;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', href] : [href];
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export async function openCurrent(home, { launch = true, now = Date.now() } = {}) {
  const state = loadState(home);
  if (!state.ad?.url) return { ok: false, message: '열 광고가 없습니다.' };
  const href = safeHttp(state.ad.url);
  if (!href) return { ok: false, message: '광고 주소가 http(s)가 아니라 열지 않았습니다.' };
  const result = await report(home, state.ad, 'click', now);
  if (launch) launchUrl(href);
  const lines = [`광고를 엽니다.`, href];
  if (result.duplicate) lines.push('조금 전에 연 광고입니다. 포인트는 다시 쌓지 않습니다.');
  else if (result.points > 0) lines.push(`클릭 ${formatPoints(result.points)}P`);
  else lines.push('오늘 상한이라 포인트는 없습니다.');
  if (result.queued) lines.push('서버가 없어 로컬 큐에 넣었습니다.');
  else if (result.delivered) lines.push('서버에 기록을 보냈습니다.');
  else if (result.points > 0) lines.push('로컬 장부에만 반영했습니다.');
  return { ok: true, url: href, ...result, message: lines.join('\n') };
}

export async function balanceText(home) {
  await flushQueue(home);
  const cfg = loadConfig(home);
  const ledger = loadLedger(home);
  const pending = readQueue(home).length;
  const lines = [
    `오늘 ${formatPoints(todayPoints(ledger))}P`,
    `누적 ${formatPoints(ledger.totalPoints)}P`,
    `대기 전송 ${pending}건`,
  ];
  const remote = await fetchBalance(cfg.server, cfg.anonId);
  lines.push(remote == null ? '서버에 연결하지 못했습니다. 로컬 장부입니다.' : `서버 잔액 ${formatPoints(remote)}P`);
  return lines.join('\n');
}

export function prefsText(cfg) {
  const blocked = cfg.blocked.length ? cfg.blocked.join(', ') : '(없음)';
  return [
    `서버: ${cfg.server}`,
    `최저 단가: ${cfg.floor}원/노출`,
    `차단: ${blocked}`,
    `시간당 최대: ${cfg.maxPerHour}`,
    `익명 아이디: ${cfg.anonId}`,
  ].join('\n');
}

export function updatePrefs(home, patch) {
  return saveConfig(home, patch);
}

export async function runDemo(home, { waitMs = DEMO_WAIT_MS, log = (line) => process.stdout.write(line) } = {}) {
  log('[시연] 프롬프트 제출. 원문은 저장하지 않습니다.\n');
  const state = await onPrompt({
    hook_event_name: 'UserPromptSubmit',
    prompt: DEMO_PROMPT,
    cwd: process.cwd(),
  }, home);
  log(`[시연] 분류: ${categoryName(state.category)}\n`);
  const ticks = 4;
  const slice = Math.max(1, Math.round(waitMs / ticks));
  for (let i = 0; i < ticks; i += 1) {
    log(`${renderStatus(home)}\n`);
    await new Promise((resolve) => setTimeout(resolve, slice));
  }
  const result = await onStop({ hook_event_name: 'Stop' }, home, state.since + waitMs);
  log(`${renderStatus(home)}\n`);
  if (result.points > 0) log(`[시연] 응답 종료. 노출 ${formatPoints(result.points)}P\n`);
  else log('[시연] 응답 종료. 노출이 5초 미만이라 포인트는 없습니다.\n');
  const ledger = loadLedger(home);
  log(`[시연] 오늘 ${formatPoints(todayPoints(ledger))}P · 누적 ${formatPoints(ledger.totalPoints)}P\n`);
  return result;
}

export { categoryName };
