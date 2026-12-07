import { classify } from '../lib/classify.js';
import {
  findShown,
  generatingFromSignals,
  isSubmitKey,
  lastTextLength,
  matchesAnySelector,
  nextGrowthStreak,
  readText,
  siteForHost,
} from './detect.js';

const site = siteForHost(globalThis.location?.hostname || '');
if (site) start(site);

function send(payload) {
  try {
    chrome.runtime.sendMessage(payload, () => {
      try { void chrome.runtime.lastError; } catch { /* 확장 재로드 */ }
    });
  } catch {
    // 확장이 다시 로드되면 메시지가 실패한다.
  }
}

function start(current) {
  let prevLen = null;
  let grewStreak = 0;
  let generating = false;
  let scanTimer = 0;
  let stopTimer = 0;

  function publish(next) {
    if (next) {
      clearTimeout(stopTimer);
      if (!generating) {
        generating = true;
        send({ type: 'GENERATING', generating: true });
      }
      return;
    }
    clearTimeout(stopTimer);
    stopTimer = setTimeout(() => {
      if (!generating) return;
      generating = false;
      send({ type: 'GENERATING', generating: false });
    }, 500);
  }

  function scan() {
    try {
      const stopVisible = !!findShown(document, current.stop);
      const nextLen = lastTextLength(document, current.response);
      grewStreak = nextGrowthStreak(grewStreak, prevLen, nextLen);
      prevLen = nextLen;
      publish(generatingFromSignals({ stopVisible, grewStreak }).generating);
    } catch {
      // 선택자 오류로 스크립트를 죽이지 않는다.
    }
  }

  function schedule() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 200);
  }

  function onSend() {
    try {
      const raw = readText(findShown(document, current.composer));
      if (!String(raw).trim()) return;
      const category = classify(raw).category;
      send({ type: 'CLASSIFIED', category });
    } catch {
      // 입력창을 못 읽어도 감시는 유지한다.
    }
  }

  document.addEventListener('keydown', (event) => {
    try {
      if (!isSubmitKey(event)) return;
      if (!matchesAnySelector(event.target, current.composer)) return;
      onSend();
    } catch {
      // 키 처리 실패는 무시한다.
    }
  }, true);

  document.addEventListener('click', (event) => {
    try {
      if (!matchesAnySelector(event.target, current.send)) return;
      onSend();
    } catch {
      // 클릭 처리 실패는 무시한다.
    }
  }, true);

  try {
    const observer = new MutationObserver(() => schedule());
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-label', 'aria-hidden', 'data-testid', 'class', 'hidden', 'disabled'],
    });
  } catch {
    // 관찰을 못 해도 전송 시점 분류는 동작한다.
  }

  scan();
}

// 화면 안 광고 레이어
import('./overlay.js').then(({ renderOverlay }) => {
  try { chrome.runtime.onMessage.addListener((msg) => { renderOverlay(msg); return false; }); } catch { /* 확장 재로드 */ }
}).catch(() => {});
