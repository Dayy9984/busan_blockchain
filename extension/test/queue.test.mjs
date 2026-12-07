import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyDecision,
  decideRetry,
  enqueue,
  impressionBody,
  impressionKeys,
  normalizeHistory,
  normalizeQueue,
  safeHttpUrl,
} from '../src/queue.js';

test('서버로 보내는 본문은 허용된 필드뿐', () => {
  const body = impressionBody({
    anonId: 'anon-1',
    campaignId: 'c_busan_fe',
    surface: 'web',
    kind: 'view',
    ts: 100,
    nonce: 'nonce-1',
    category: 'dev.frontend',
    prompt: '비밀 문장',
    text: '비밀 문장',
  });
  assert.deepEqual(Object.keys(body).sort(), [...impressionKeys()].sort());
  assert.equal(body.category, undefined);
  assert.equal(JSON.stringify(body).includes('비밀'), false);
  assert.throws(() => impressionBody({ ...body, surface: 'banner' }));
  assert.throws(() => impressionBody({ ...body, kind: 'hover' }));
  assert.throws(() => impressionBody({ ...body, anonId: '' }));
});

test('큐는 nonce로 중복을 막고 실패는 다시, 성공·거절은 뺀다', () => {
  const item = { body: impressionBody({
    anonId: 'a', campaignId: 'c', surface: 'web', kind: 'click', ts: 1, nonce: 'n',
  }), attempts: 0 };
  const once = enqueue([], item);
  const twice = enqueue(once, item);
  assert.equal(twice.length, 1);
  assert.equal(twice, once);
  const retried = applyDecision(once, 'n', 'retry');
  assert.equal(retried[0].attempts, 1);
  assert.equal(applyDecision(retried, 'n', 'done').length, 0);
  assert.equal(applyDecision(retried, 'n', 'drop').length, 0);
  assert.equal(decideRetry(200), 'done');
  assert.equal(decideRetry(409), 'done');
  assert.equal(decideRetry(400), 'drop');
  assert.equal(decideRetry(422), 'drop');
  assert.equal(decideRetry(404), 'retry');
  assert.equal(decideRetry(500), 'retry');
  assert.equal(decideRetry(429), 'retry');

  const normalized = normalizeQueue([
    item,
    { body: { nope: true } },
    { anonId: 'a', campaignId: 'c', surface: 'web', kind: 'view', ts: 2, nonce: 'n2' },
  ]);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[1].body.nonce, 'n2');
});

test('10분 지난 노출 기록은 버리고 주소는 http(s)만 연다', () => {
  const now = 1_000_000;
  const history = normalizeHistory([
    { campaignId: 'new', ts: now - 1000 },
    { campaignId: 'old', ts: now - 10 * 60 * 1000 - 1 },
    { campaignId: '', ts: now },
    null,
  ], now);
  assert.deepEqual(history, [{ campaignId: 'new', ts: now - 1000 }]);
  assert.equal(safeHttpUrl('https://example.com/a?c=1'), 'https://example.com/a?c=1');
  assert.equal(safeHttpUrl('http://localhost:47800/x'), 'http://localhost:47800/x');
  assert.equal(safeHttpUrl('javascript:alert(1)'), null);
  assert.equal(safeHttpUrl('http://user:pw@localhost/'), null);
  assert.equal(safeHttpUrl('not a url'), null);
});
