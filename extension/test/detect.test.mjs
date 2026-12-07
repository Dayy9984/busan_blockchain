import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SITES,
  allMatches,
  findShown,
  generatingFromSignals,
  isShown,
  isSubmitKey,
  lastTextLength,
  matchesAnySelector,
  nextGrowthStreak,
  readText,
  siteForHost,
} from '../src/detect.js';

function el(opts = {}) {
  return {
    hidden: opts.hidden === true,
    value: opts.value,
    innerText: opts.innerText,
    textContent: opts.textContent,
    getAttribute(name) {
      return name === 'aria-hidden' ? (opts.ariaHidden ?? null) : null;
    },
    getBoundingClientRect() {
      if (opts.noRect) return undefined;
      return { width: opts.w ?? 10, height: opts.h ?? 10 };
    },
  };
}

function root(map) {
  return {
    querySelectorAll(sel) {
      if (map[sel] === 'throw') throw new Error('bad selector');
      return map[sel] || [];
    },
  };
}

test('세 사이트 모두 중지·입력·전송·응답 선택자를 여러 개 가진다', () => {
  for (const id of ['chatgpt', 'claude', 'gemini']) {
    const site = SITES[id];
    assert.equal(site.id, id);
    assert.ok(site.stop.length >= 3, id);
    assert.ok(site.composer.length >= 2, id);
    assert.ok(site.send.length >= 2, id);
    assert.ok(site.response.length >= 2, id);
  }
  assert.ok(SITES.chatgpt.stop.some((s) => s.includes('stop-button')));
  assert.ok(SITES.chatgpt.stop.some((s) => s.includes('중지')));
  assert.ok(SITES.chatgpt.stop.some((s) => s.includes('Stop')));
  assert.ok(SITES.claude.stop.some((s) => /Stop/i.test(s)));
  assert.ok(SITES.gemini.stop.some((s) => s.includes('stop') || s.includes('중지')));
});

test('호스트로 사이트를 고른다', () => {
  assert.equal(siteForHost('chatgpt.com').id, 'chatgpt');
  assert.equal(siteForHost('www.chatgpt.com').id, 'chatgpt');
  assert.equal(siteForHost('claude.ai').id, 'claude');
  assert.equal(siteForHost('gemini.google.com').id, 'gemini');
  assert.equal(siteForHost('example.com'), null);
  assert.equal(siteForHost('notchatgpt.com'), null);
});

test('깨진 선택자는 건너뛰고 보이는 중지 버튼을 찾는다', () => {
  const shown = el();
  const hidden = el({ hidden: true });
  const found = findShown(root({
    'BROKEN[': 'throw',
    'button[aria-label="중지"]': [hidden, shown],
  }), ['BROKEN[', 'button[aria-label="중지"]']);
  assert.equal(found, shown);
  assert.equal(findShown(null, ['x']), null);
  assert.equal(findShown(root({}), null), null);
});

test('숨김·0크기·aria-hidden 은 보이지 않는다', () => {
  assert.equal(isShown(el({ hidden: true })), false);
  assert.equal(isShown(el({ ariaHidden: 'true' })), false);
  assert.equal(isShown(el({ w: 0, h: 10 })), false);
  assert.equal(isShown(el()), true);
  assert.equal(isShown(null), false);
});

test('응답 길이가 두 번 늘면 생성 중, 중지 버튼이면 즉시 생성 중', () => {
  assert.equal(nextGrowthStreak(0, null, 40), 0);
  assert.equal(nextGrowthStreak(0, 10, 10), 0);
  assert.equal(nextGrowthStreak(0, 10, 18), 1);
  assert.equal(nextGrowthStreak(1, 18, 30), 2);
  assert.deepEqual(generatingFromSignals({ stopVisible: false, grewStreak: 1 }), {
    generating: false,
    reason: 'idle',
  });
  assert.deepEqual(generatingFromSignals({ stopVisible: false, grewStreak: 2 }), {
    generating: true,
    reason: 'growth',
  });
  assert.deepEqual(generatingFromSignals({ stopVisible: true, grewStreak: 0 }), {
    generating: true,
    reason: 'stop',
  });
});

test('마지막 응답 길이만 읽고 입력값은 value를 우선한다', () => {
  const box = root({
    '.a': [el({ textContent: '가' })],
    '.b': [el({ textContent: '가나다' })],
  });
  assert.equal(lastTextLength(box, ['.a', 'BROKEN[', '.b']), 3);
  assert.equal(lastTextLength(null, ['.a']), 0);
  assert.equal(readText(el({ value: '입력', textContent: '다른값' })), '입력');
  assert.equal(readText(null), '');
  assert.deepEqual(allMatches(root({ 'BROKEN[': 'throw', '.a': [1] }), ['BROKEN[', '.a']), [1]);
});

test('전송 키와 선택자 매칭은 예외를 삼킨다', () => {
  assert.equal(isSubmitKey({ key: 'Enter' }), true);
  assert.equal(isSubmitKey({ key: 'Enter', shiftKey: true }), false);
  assert.equal(isSubmitKey({ key: 'Enter', isComposing: true }), false);
  assert.equal(isSubmitKey({ key: 'Enter', keyCode: 229 }), false);
  assert.equal(isSubmitKey({ key: 'a' }), false);
  const node = {
    nodeType: 1,
    closest(sel) {
      if (sel === 'BROKEN[') throw new Error('bad');
      return sel === 'button[aria-label="전송"]' ? { ok: true } : null;
    },
  };
  assert.equal(matchesAnySelector(node, ['BROKEN[', 'button[aria-label="전송"]']), true);
  assert.equal(matchesAnySelector(node, ['button[aria-label="없음"]']), false);
  assert.equal(matchesAnySelector(null, ['x']), false);
});
