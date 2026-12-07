import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PREFS, sanitizePrefs, serverAccepted } from '../src/prefs.js';
import { acceptContentMessage, acceptPanelMessage, knownCategory } from '../src/protocol.js';

test('콘텐츠 메시지는 카테고리 또는 생성 여부만 받고 원문은 거절한다', () => {
  assert.deepEqual(acceptContentMessage({ type: 'CLASSIFIED', category: 'travel' }), {
    type: 'CLASSIFIED',
    category: 'travel',
  });
  assert.deepEqual(acceptContentMessage({ type: 'GENERATING', generating: false }), {
    type: 'GENERATING',
    generating: false,
  });
  assert.equal(acceptContentMessage({ type: 'CLASSIFIED', category: 'travel', prompt: '비밀' }), null);
  assert.equal(acceptContentMessage({ type: 'CLASSIFIED', category: 'travel', text: '비밀' }), null);
  assert.equal(acceptContentMessage({ type: 'CLASSIFIED', category: '' }), null);
  assert.equal(acceptContentMessage(['CLASSIFIED']), null);
  assert.equal(knownCategory('dev.frontend', ['dev.frontend', 'general']), 'dev.frontend');
  assert.equal(knownCategory('nope', ['general']), 'general');
});

test('패널 메시지와 설정은 모르는 필드를 남기지 않는다', () => {
  assert.deepEqual(acceptPanelMessage({ type: 'SIM_STOP' }), { type: 'SIM_STOP' });
  assert.equal(acceptPanelMessage({ type: 'SIM_START', category: 'game', prompt: 'x' }), null);
  assert.deepEqual(acceptPanelMessage({ type: 'SIM_START', category: 'game' }), {
    type: 'SIM_START',
    category: 'game',
  });
  assert.equal(acceptPanelMessage({ type: 'HELLO', extra: 1 }), null);
  assert.equal(acceptPanelMessage({ type: 'PREFS', prefs: { prompt: '비밀' } }), null);
  const prefs = sanitizePrefs({
    serverUrl: 'http://localhost:9999/ads',
    prompt: '비밀',
    floorKrwPerView: -3,
    maxPerHour: 4.2,
    demoMode: 'true',
    blockedCategories: ['travel', 'travel', 1, ''],
  });
  assert.equal(prefs.serverUrl, 'http://localhost:9999');
  assert.equal(Object.hasOwn(prefs, 'prompt'), false);
  assert.equal(prefs.floorKrwPerView, 0);
  assert.equal(prefs.maxPerHour, 4);
  assert.equal(prefs.demoMode, true);
  assert.deepEqual(prefs.blockedCategories, ['travel']);
  assert.equal(sanitizePrefs({ serverUrl: 'javascript:alert(1)' }).serverUrl, DEFAULT_PREFS.serverUrl);
  assert.equal(serverAccepted('http://127.0.0.1:47800'), true);
  assert.equal(serverAccepted('http://user:pass@localhost:47800'), false);
  assert.equal(serverAccepted(''), false);
});
