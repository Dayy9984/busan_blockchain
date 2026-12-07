import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PREFS, sanitizePrefs, serverAccepted } from '../src/prefs.js';
import { acceptContentMessage, acceptPanelMessage, knownCategory, stateForPanel } from '../src/protocol.js';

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
  assert.equal(DEFAULT_PREFS.rpcUrl, 'http://127.0.0.1:18899');
  assert.equal(sanitizePrefs({}).rpcUrl, 'http://127.0.0.1:18899');
  assert.equal(sanitizePrefs({ rpcUrl: 'javascript:alert(1)' }).rpcUrl, DEFAULT_PREFS.rpcUrl);
  assert.equal(sanitizePrefs({ rpcUrl: 'https://api.devnet.solana.com/' }).rpcUrl, 'https://api.devnet.solana.com');
  assert.equal(sanitizePrefs({ rpcUrl: 'http://127.0.0.1:18899/rpc?x=1#h' }).rpcUrl, 'http://127.0.0.1:18899/rpc');
});

test('패널 상태에 익명 아이디를 싣고 대화 원문은 뺀다', () => {
  const anonId = '11111111-2222-4333-8444-555555555555';
  const out = stateForPanel({
    type: 'STATE',
    anonId,
    consented: true,
    prompt: '대화 원문',
    prefs: { rpcUrl: 'http://127.0.0.1:18899', prompt: '대화 원문' },
  });
  assert.equal(out.anonId, anonId);
  assert.equal(out.type, 'STATE');
  assert.equal(Object.hasOwn(out, 'prompt'), false);
  assert.equal(Object.hasOwn(out.prefs, 'prompt'), false);
  assert.equal(out.prefs.rpcUrl, 'http://127.0.0.1:18899');
  assert.equal(stateForPanel({ type: 'STATE', anonId: 'bad id' }).anonId, '');
  assert.equal(stateForPanel({ type: 'NOPE', anonId }), null);
});
