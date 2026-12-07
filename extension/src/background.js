// 대화 원문은 받지 않는다. 서버에는 캠페인·노출 종류·시각·임의 아이디·nonce만 보낸다.
import { categoryName } from '../lib/classify.js';
import TAXONOMY from '../lib/taxonomy.js';
import { userPoints } from '../lib/pickAd.js';
import { chooseAd, usableAds } from './offer.js';
import {
  DAILY_CAP, HOLD_MS, credit, emptyLedger, normalizeLedger, pointsOn, viewEligible,
} from './points.js';
import { DEFAULT_PREFS, sanitizePrefs, serverAccepted } from './prefs.js';
import { acceptContentMessage, acceptPanelMessage, knownCategory, stateForPanel } from './protocol.js';
import {
  applyDecision, decideRetry, enqueue, impressionBody, normalizeHistory, normalizeQueue, safeHttpUrl,
} from './queue.js';

const CODES = TAXONOMY.map((c) => c.code);
const STORE_KEYS = ['consented', 'anonId', 'prefs', 'ledger', 'queue', 'history'];

const mem = {
  consented: false,
  anonId: '',
  prefs: { ...DEFAULT_PREFS },
  ledger: emptyLedger(),
  queue: [],
  history: [],
  generating: false,
  panelVisible: false,
  overlayTab: null,
  category: 'general',
  ad: null,
  shownAt: null,
  creditedNonce: null,
  clickCredited: false,
  sim: false,
  notice: null,
  port: null,
  ads: [],
  adsSource: 'sample',
  adsMode: '',
  adsAt: 0,
  classifiedAt: 0,
  offering: false,
  offerAgain: false,
  epoch: 0,
};

let readyPromise = Promise.resolve();
let persistChain = Promise.resolve();
let flushing = false;
let flushAgain = false;

function snapshot() {
  return {
    consented: mem.consented,
    anonId: mem.anonId,
    prefs: mem.prefs,
    ledger: mem.ledger,
    queue: mem.queue,
    history: mem.history,
  };
}

function persist() {
  const snap = snapshot();
  persistChain = persistChain.then(() => new Promise((resolve) => {
    chrome.storage.local.set(snap, () => resolve());
  }));
  return persistChain;
}

function storageGet(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, (data) => resolve(data || {}));
  });
}

function publicState() {
  const ad = mem.ad;
  return stateForPanel({
    type: 'STATE',
    anonId: mem.anonId,
    consented: mem.consented,
    status: mem.generating ? 'thinking' : 'idle',
    sim: mem.sim,
    ad: ad ? {
      advertiser: String(ad.advertiser || ''),
      title: String(ad.title || ''),
      body: String(ad.body || ''),
      image: ad.image ? (/^https?:/.test(ad.image) ? String(ad.image) : chrome.runtime.getURL('lib/' + ad.image)) : '',
    } : null,
    categoryName: ad ? categoryName(mem.category || 'general') : '',
    shownAt: mem.shownAt,
    holdMs: HOLD_MS,
    credited: Boolean(mem.creditedNonce),
    todayPoints: pointsOn(mem.ledger, Date.now()),
    totalPoints: mem.ledger.totalPoints || 0,
    dailyCap: DAILY_CAP,
    notice: mem.notice,
    queueLength: mem.queue.length,
    adsSource: mem.adsSource,
    demoMode: Boolean(mem.prefs.demoMode),
    prefs: mem.prefs,
  });
}

// 화면 안 오버레이: 생성 중인 AI 탭에 우리 레이어로 광고를 띄운다(사이트 DOM은 바꾸지 않음).
function surfaceVisible() {
  return mem.panelVisible || mem.overlayTab != null;
}

function pushOverlay() {
  if (mem.overlayTab == null) return;
  const st = publicState();
  const msg = {
    type: 'JAMKKAN_OVERLAY',
    show: Boolean(st && st.consented && st.status === 'thinking' && st.ad),
    ad: st?.ad || null,
    categoryName: st?.categoryName || '',
    shownAt: st?.shownAt || null,
    holdMs: st?.holdMs || 5000,
    credited: Boolean(st?.credited),
    todayPoints: st?.todayPoints || 0,
    url: mem.ad?.url || '',
  };
  try { chrome.tabs.sendMessage(mem.overlayTab, msg).catch?.(() => {}); } catch { /* 탭이 닫힘 */ }
}

function push() {
  pushOverlay();
  if (!mem.port) return;
  const state = publicState();
  if (!state) return;
  try {
    mem.port.postMessage(state);
  } catch {
    // 패널이 이미 닫힌 경우.
  }
}

function setBadge() {
  try {
    chrome.action.setBadgeBackgroundColor({ color: '#2E58BD' });
    chrome.action.setBadgeText({ text: mem.generating ? '중' : '' });
  } catch {
    // 배지 실패는 무시.
  }
}

function invalidate() {
  mem.epoch += 1;
  clearTimeout(mem.holdTimer);
}

async function fetchWithTimeout(url, ms, init) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timer);
  }
}

async function loadSample() {
  const res = await fetch(chrome.runtime.getURL('lib/ads.sample.json'));
  if (!res.ok) return [];
  return usableAds(await res.json());
}

async function ensureAds(force) {
  const mode = mem.prefs.demoMode ? 'demo' : 'live';
  if (!force && mem.ads.length && mem.adsMode === mode && Date.now() - mem.adsAt < 300000) return;
  if (mem.prefs.demoMode) {
    mem.ads = await loadSample();
    mem.adsSource = 'sample';
  } else {
    try {
      const res = await fetchWithTimeout(`${mem.prefs.serverUrl}/ads`, 4000);
      if (!res.ok) throw new Error('status');
      const ads = usableAds(await res.json());
      if (!ads.length) throw new Error('empty');
      mem.ads = ads;
      mem.adsSource = 'server';
    } catch {
      mem.ads = await loadSample();
      mem.adsSource = 'sample';
      mem.notice = '서버 광고 목록을 받지 못했습니다. 기기의 샘플 광고를 사용합니다.';
    }
  }
  mem.adsMode = mode;
  mem.adsAt = Date.now();
}

function scheduleHold() {
  clearTimeout(mem.holdTimer);
  if (!mem.shownAt || mem.creditedNonce) return;
  const wait = Math.max(0, HOLD_MS - (Date.now() - mem.shownAt)) + 30;
  mem.holdTimer = setTimeout(() => {
    checkCredit(Date.now());
    push();
  }, wait);
}

function checkCredit(now = Date.now()) {
  if (!viewEligible({
    panelVisible: surfaceVisible(),
    generating: mem.generating,
    shownAt: mem.shownAt,
    credited: Boolean(mem.creditedNonce),
    now,
  })) return false;
  if (!mem.ad?.id) return false;
  const nonce = crypto.randomUUID();
  const result = credit(mem.ledger, {
    nonce,
    points: userPoints(mem.ad, 'view'),
    ts: now,
    kind: 'view',
    campaignId: mem.ad.id,
  });
  if (!result.accepted) {
    mem.creditedNonce = 'closed';
    if (result.reason === 'cap') mem.notice = '오늘 상한 300P에 도달했습니다.';
    return false;
  }
  mem.ledger = result.ledger;
  mem.creditedNonce = nonce;
  if (!mem.prefs.demoMode) {
    try {
      const body = impressionBody({
        anonId: mem.anonId,
        campaignId: mem.ad.id,
        surface: 'web',
        kind: 'view',
        ts: now,
        nonce,
      });
      mem.queue = enqueue(mem.queue, { body, attempts: 0 });
    } catch {
      // 형식 오류면 로컬 장부만 남긴다.
    }
  }
  void persist().then(() => flush());
  return true;
}

async function maybeOffer() {
  if (!mem.consented || !mem.generating || !surfaceVisible()) return;
  if (mem.ad && mem.shownAt && !mem.creditedNonce) return;
  if (mem.offering) {
    mem.offerAgain = true;
    return;
  }
  mem.offering = true;
  const token = mem.epoch;
  try {
    await ensureAds(false);
    if (token !== mem.epoch || !mem.generating || !surfaceVisible()) return;
    if (mem.ad && mem.shownAt && !mem.creditedNonce) return;
    const now = Date.now();
    const picked = chooseAd({
      ads: mem.ads,
      category: mem.category,
      prefs: mem.prefs,
      history: mem.history,
      now,
      ledger: mem.ledger,
    });
    if (!picked.ad) {
      mem.ad = null;
      mem.shownAt = null;
      mem.notice = picked.reason === 'cap'
        ? '오늘 상한 300P에 도달했습니다.'
        : picked.reason === 'hour'
          ? '시간당 최대 횟수에 도달했습니다.'
          : '조건에 맞는 광고가 없습니다.';
      push();
      return;
    }
    mem.ad = picked.ad;
    mem.shownAt = now;
    mem.creditedNonce = null;
    mem.clickCredited = false;
    mem.history = [...mem.history, { campaignId: picked.ad.id, ts: now }].slice(-50);
    scheduleHold();
    push();
    void persist();
  } finally {
    mem.offering = false;
    if (mem.offerAgain) {
      mem.offerAgain = false;
      void maybeOffer();
    }
  }
}

function stopActivity() {
  checkCredit(Date.now());
  invalidate();
  mem.sim = false;
  mem.generating = false;
  clearTimeout(mem.simTimer);
  clearTimeout(mem.offerDelay);
  mem.offerDelay = null;
  if (!mem.creditedNonce) {
    const missed = mem.shownAt != null;
    mem.ad = null;
    mem.shownAt = null;
    if (missed) mem.notice = '5초 전에 끝나 적립되지 않았습니다.';
  }
  setBadge();
  push();
}

function onClassified(category) {
  const next = knownCategory(category, CODES);
  const now = Date.now();
  if (next === mem.category && mem.ad && now - mem.classifiedAt < 800) return;
  mem.classifiedAt = now;
  mem.category = next;
  invalidate();
  mem.creditedNonce = null;
  mem.clickCredited = false;
  mem.ad = null;
  mem.shownAt = null;
  clearTimeout(mem.offerDelay);
  mem.offerDelay = null;
  if (mem.generating) void maybeOffer();
}

function onGenerating(value) {
  if (value) {
    mem.generating = true;
    setBadge();
    clearTimeout(mem.offerDelay);
    mem.offerDelay = setTimeout(() => {
      mem.offerDelay = null;
      if (mem.generating) void maybeOffer();
    }, 350);
    push();
    return;
  }
  stopActivity();
}

async function onSim(category) {
  if (!mem.consented) return;
  invalidate();
  mem.sim = true;
  mem.generating = true;
  mem.category = knownCategory(category, CODES);
  mem.creditedNonce = null;
  mem.clickCredited = false;
  mem.ad = null;
  mem.shownAt = null;
  mem.notice = null;
  clearTimeout(mem.simTimer);
  setBadge();
  push();
  await maybeOffer();
  if (!mem.sim) return;
  mem.simTimer = setTimeout(() => stopActivity(), 7000);
}

async function onPrefs(raw) {
  if (typeof raw?.serverUrl === 'string' && raw.serverUrl.trim() && !serverAccepted(raw.serverUrl)) {
    mem.notice = '서버 주소는 http 또는 https만 사용할 수 있습니다.';
  }
  const next = sanitizePrefs(raw, mem.prefs);
  const changed = next.serverUrl !== mem.prefs.serverUrl || next.demoMode !== mem.prefs.demoMode;
  mem.prefs = next;
  if (changed) {
    mem.adsAt = 0;
    await ensureAds(true);
  }
  await persist();
  push();
}

async function openAd() {
  const href = safeHttpUrl(mem.ad?.url);
  if (!href || !mem.consented) return;
  try {
    await chrome.tabs.create({ url: href });
  } catch {
    return;
  }
  if (mem.clickCredited || !mem.ad?.id) return;
  const now = Date.now();
  const nonce = crypto.randomUUID();
  const result = credit(mem.ledger, {
    nonce,
    points: userPoints(mem.ad, 'click'),
    ts: now,
    kind: 'click',
    campaignId: mem.ad.id,
  });
  if (!result.accepted) {
    if (result.reason === 'cap') mem.notice = '오늘 상한 300P에 도달했습니다.';
    push();
    return;
  }
  mem.ledger = result.ledger;
  mem.clickCredited = true;
  if (!mem.prefs.demoMode) {
    try {
      const body = impressionBody({
        anonId: mem.anonId,
        campaignId: mem.ad.id,
        surface: 'web',
        kind: 'click',
        ts: now,
        nonce,
      });
      mem.queue = enqueue(mem.queue, { body, attempts: 0 });
    } catch {
      // 로컬 장부만 남긴다.
    }
  }
  await persist();
  push();
  void flush();
}

async function drain() {
  let guard = 0;
  while (mem.queue.length && guard < 20) {
    guard += 1;
    const item = mem.queue[0];
    let decision = 'retry';
    try {
      const res = await fetchWithTimeout(`${mem.prefs.serverUrl}/impressions`, 4000, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(item.body),
      });
      decision = decideRetry(res.status);
    } catch {
      mem.queue = applyDecision(mem.queue, item.body.nonce, 'retry');
      mem.notice = '서버에 연결하지 못했습니다. 이 기기에 기록하고 나중에 다시 보냅니다.';
      await persist();
      push();
      return;
    }
    mem.queue = applyDecision(mem.queue, item.body.nonce, decision);
    await persist();
    if (decision === 'retry') return;
  }
  push();
}

async function flush() {
  if (mem.prefs.demoMode) return;
  if (!mem.queue.length) return;
  if (flushing) {
    flushAgain = true;
    return;
  }
  flushing = true;
  try {
    await drain();
  } finally {
    flushing = false;
    if (flushAgain) {
      flushAgain = false;
      await flush();
    }
  }
}

function markVisible() {
  const opened = !mem.panelVisible;
  mem.panelVisible = true;
  if (mem.generating && !mem.creditedNonce) {
    if (opened && !mem.ad && !mem.offerDelay) void maybeOffer();
    else if (mem.ad && !mem.shownAt) {
      mem.shownAt = Date.now();
      scheduleHold();
    }
  }
  checkCredit();
  push();
}

async function handlePanel(raw) {
  await readyPromise;
  const msg = acceptPanelMessage(raw);
  if (!msg) return;
  if (msg.type === 'HELLO' || msg.type === 'HEARTBEAT') {
    markVisible();
    return;
  }
  if (msg.type === 'CONSENT') {
    mem.consented = msg.accepted;
    if (!msg.accepted) {
      invalidate();
      mem.generating = false;
      mem.sim = false;
      mem.ad = null;
      mem.shownAt = null;
      clearTimeout(mem.simTimer);
      setBadge();
    }
    await persist();
    push();
    return;
  }
  if (!mem.consented) return;
  if (msg.type === 'PREFS') {
    await onPrefs(msg.prefs);
    return;
  }
  if (msg.type === 'SIM_START') {
    await onSim(msg.category);
    return;
  }
  if (msg.type === 'SIM_STOP') {
    stopActivity();
    return;
  }
  if (msg.type === 'OPEN_AD') await openAd();
}

async function boot() {
  const data = await storageGet(STORE_KEYS);
  mem.consented = data.consented === true;
  mem.anonId = typeof data.anonId === 'string' && data.anonId ? data.anonId : crypto.randomUUID();
  mem.prefs = sanitizePrefs(data.prefs);
  mem.ledger = normalizeLedger(data.ledger);
  mem.queue = normalizeQueue(data.queue);
  mem.history = normalizeHistory(data.history);
  if (data.anonId !== mem.anonId) await persist();
  try {
    await ensureAds(true);
  } catch {
    mem.ads = [];
  }
  await flush();
  setBadge();
}

function wire() {
  readyPromise = boot().catch(() => {});
  chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true })?.catch?.(() => {});
  chrome.runtime.onInstalled.addListener((details) => {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
    if (details?.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('ui/onboarding.html') }).catch?.(() => {});
  });
  chrome.alarms.create('jamkkan-flush', { periodInMinutes: 1 });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== 'jamkkan-flush') return;
    readyPromise.then(() => flush()).catch(() => {});
  });
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (sender?.id !== chrome.runtime.id) return false;
    readyPromise.then(() => {
      const safe = acceptContentMessage(msg);
      if (!safe || !mem.consented || mem.sim) return;
      if (sender?.tab?.id != null && safe.type === 'GENERATING') {
        if (safe.generating) mem.overlayTab = sender.tab.id;
      }
      if (safe.type === 'CLASSIFIED') onClassified(safe.category);
      else onGenerating(safe.generating);
      if (safe.type === 'GENERATING' && !safe.generating) { pushOverlay(); mem.overlayTab = null; }
    }).catch(() => {});
    return false;
  });
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'jamkkan') return;
    if (port.sender?.id && port.sender.id !== chrome.runtime.id) return;
    mem.port = port;
    port.onDisconnect.addListener(() => {
      if (mem.port !== port) return;
      mem.port = null;
      mem.panelVisible = false;
      if (!mem.creditedNonce) mem.shownAt = null;
    });
    port.onMessage.addListener((msg) => {
      handlePanel(msg).catch(() => {});
    });
    readyPromise.then(() => push()).catch(() => {});
  });
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onConnect) wire();
