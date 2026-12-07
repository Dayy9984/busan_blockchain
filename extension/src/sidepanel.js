import TAXONOMY from '../lib/taxonomy.js';
import { DEFAULT_BLOCKED } from '../lib/pickAd.js';
import { DEFAULT_PREFS, serverAccepted } from './prefs.js';

const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const consentEl = $('consent');
const appEl = $('app');
const cardEl = $('ad-card');
const whoEl = $('ad-who');
const titleEl = $('ad-title');
const bodyEl = $('ad-body');
const openBtn = $('open-ad');
const whyEl = $('why-name');
const meterEl = $('meter');
const barEl = $('meter-bar');
const meterLabel = $('meter-label');
const todayEl = $('today');
const totalEl = $('total');
const capEl = $('cap-line');
const modeEl = $('mode-line');
const queueEl = $('queue-line');
const noticeEl = $('notice');
const topicEl = $('topic');
const simBtn = $('sim');
const floorEl = $('floor');
const maxEl = $('max');
const serverEl = $('server');
const demoEl = $('demo');
const blocksEl = $('blocks');
const lockedEl = $('locked');
const savedEl = $('saved');

let port = null;
let state = null;
let filled = false;
let saveTimer = 0;
let frame = 0;

function formatPoints(n) {
  const v = Math.round(Number(n) * 100) / 100;
  if (!Number.isFinite(v)) return '0';
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

function addChoice(parent, code, name, { locked = false } = {}) {
  const label = document.createElement('label');
  label.className = 'choice';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.value = code;
  if (locked) {
    input.checked = true;
    input.disabled = true;
  } else {
    input.name = 'block';
    input.addEventListener('change', queueSave);
  }
  const span = document.createElement('span');
  span.textContent = name;
  label.append(input, span);
  parent.append(label);
}

function buildTopics() {
  for (const item of TAXONOMY) {
    const option = document.createElement('option');
    option.value = item.code;
    option.textContent = item.name;
    topicEl.append(option);
    addChoice(blocksEl, item.code, item.name);
  }
  const lockedNames = { 'crypto.signal': '코인 리딩방', gambling: '도박', loan: '대출' };
  for (const code of DEFAULT_BLOCKED) addChoice(lockedEl, code, lockedNames[code] || code, { locked: true });
}

function send(msg) {
  try {
    port?.postMessage(msg);
  } catch {
    // 포트가 끊기면 다음 연결에서 다시 그린다.
  }
}

function gatherPrefs() {
  const blockedCategories = [...document.querySelectorAll('input[name="block"]:checked')].map((el) => el.value);
  return {
    floorKrwPerView: Number(floorEl.value),
    maxPerHour: Number(maxEl.value),
    serverUrl: serverEl.value.trim(),
    demoMode: demoEl.checked,
    blockedCategories,
  };
}

function queueSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    send({ type: 'PREFS', prefs: gatherPrefs() });
    savedEl.textContent = '저장됨';
  }, 200);
}

function fillPrefs(prefs) {
  const src = prefs || DEFAULT_PREFS;
  floorEl.value = String(src.floorKrwPerView ?? 0);
  maxEl.value = String(src.maxPerHour ?? DEFAULT_PREFS.maxPerHour);
  if (document.activeElement !== serverEl) serverEl.value = src.serverUrl || DEFAULT_PREFS.serverUrl;
  demoEl.checked = Boolean(src.demoMode);
  const blocked = new Set(src.blockedCategories || []);
  for (const box of document.querySelectorAll('input[name="block"]')) box.checked = blocked.has(box.value);
}

function render(next) {
  state = next;
  const thinking = next.status === 'thinking';
  statusEl.textContent = thinking ? 'AI 생각 중' : '대기';
  statusEl.classList.toggle('on', thinking);
  consentEl.hidden = next.consented;
  appEl.hidden = !next.consented;
  if (!filled && next.prefs) {
    fillPrefs(next.prefs);
    filled = true;
  } else if (next.prefs && document.activeElement !== serverEl && serverEl.value !== next.prefs.serverUrl) {
    serverEl.value = next.prefs.serverUrl;
  }
  const ad = next.ad;
  cardEl.hidden = !ad;
  openBtn.disabled = !ad;
  whoEl.textContent = ad ? ad.advertiser : '';
  titleEl.textContent = ad ? ad.title : '';
  bodyEl.textContent = ad ? ad.body : '';
  whyEl.textContent = next.categoryName || '—';
  todayEl.textContent = formatPoints(next.todayPoints);
  totalEl.textContent = formatPoints(next.totalPoints);
  capEl.textContent = `상한 ${next.dailyCap}P · 1P = 1원 · 광고비의 60% · 5,000P부터 교환 (준비 중)`;
  if (next.demoMode) modeEl.textContent = '데모 모드: 서버로 보내지 않습니다. 샘플 광고입니다.';
  else if (next.adsSource === 'sample') modeEl.textContent = '샘플 광고를 사용 중입니다.';
  else modeEl.textContent = '서버 광고 목록을 사용 중입니다.';
  queueEl.textContent = next.queueLength ? `재전송 대기 ${next.queueLength}건` : '';
  noticeEl.hidden = !next.notice;
  noticeEl.textContent = next.notice || '';
  simBtn.textContent = next.sim ? '시뮬레이션 중지' : '생성 중 시뮬레이션(주제 선택)';
  simBtn.disabled = !next.sim && !topicEl.value;
}

function paint() {
  if (state?.credited) {
    barEl.style.width = '100%';
    meterEl.setAttribute('aria-valuenow', '5');
    meterLabel.textContent = '적립됨';
  } else if (state?.status === 'thinking' && typeof state.shownAt === 'number') {
    const hold = state.holdMs || 5000;
    const p = Math.max(0, Math.min(1, (Date.now() - state.shownAt) / hold));
    barEl.style.width = `${p * 100}%`;
    meterEl.setAttribute('aria-valuenow', String(Math.round(p * 5)));
    meterLabel.textContent = p >= 1 ? '적립 확인 중' : '5초 유지 시 포인트';
  } else {
    barEl.style.width = '0%';
    meterEl.setAttribute('aria-valuenow', '0');
    meterLabel.textContent = '5초 유지 시 포인트';
  }
  frame = requestAnimationFrame(paint);
}

function connect() {
  port = chrome.runtime.connect({ name: 'jamkkan' });
  port.onMessage.addListener((msg) => {
    if (msg?.type === 'STATE') render(msg);
  });
  port.onDisconnect.addListener(() => {
    port = null;
    setTimeout(connect, 400);
  });
  port.postMessage({ type: 'HELLO' });
}

buildTopics();
$('agree').addEventListener('click', () => send({ type: 'CONSENT', accepted: true }));
$('later').addEventListener('click', () => send({ type: 'CONSENT', accepted: false }));
openBtn.addEventListener('click', () => send({ type: 'OPEN_AD' }));
topicEl.addEventListener('change', () => {
  if (state) render(state);
  else simBtn.disabled = !topicEl.value;
});
serverEl.addEventListener('change', () => {
  const value = serverEl.value.trim();
  if (serverAccepted(value)) {
    try {
      const origin = `${new URL(value).origin}/*`;
      if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/\*$/.test(origin)) {
        chrome.permissions?.request?.({ origins: [origin] });
      }
    } catch {
      // 주소가 아직 아니면 저장 단계에서 거절한다.
    }
  }
});
simBtn.addEventListener('click', () => {
  if (state?.sim) {
    send({ type: 'SIM_STOP' });
    return;
  }
  if (!topicEl.value) {
    noticeEl.hidden = false;
    noticeEl.textContent = '주제를 선택하세요.';
    return;
  }
  send({ type: 'SIM_START', category: topicEl.value });
});
for (const el of [floorEl, maxEl, serverEl, demoEl]) el.addEventListener('change', queueSave);
serverEl.addEventListener('input', queueSave);
floorEl.addEventListener('input', queueSave);
maxEl.addEventListener('input', queueSave);

connect();
setInterval(() => send({ type: 'HEARTBEAT' }), 250);
frame = requestAnimationFrame(paint);
void frame;
