import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { chooseAd } from '../src/offer.js';
import {
  DAILY_CAP,
  HOLD_MS,
  canStartView,
  credit,
  emptyLedger,
  kstDay,
  pointsOn,
  userPoints,
  viewEligible,
} from '../src/points.js';

const ads = JSON.parse(readFileSync(new URL('../lib/ads.sample.json', import.meta.url), 'utf8'));
const now = Date.UTC(2026, 11, 6, 15, 0, 0);

test('노출은 cpm/1000의 60%, 클릭은 cpc의 60%', () => {
  assert.equal(userPoints({ cpmKrw: 10000 }, 'view'), 6);
  assert.equal(userPoints({ cpmKrw: 15000 }, 'view'), 9);
  assert.equal(userPoints({ cpcKrw: 400 }, 'click'), 240);
});

test('한국 날짜 경계와 하루 상한, 중복 nonce', () => {
  assert.equal(kstDay(now), '2026-12-07');
  assert.equal(kstDay(Date.UTC(2026, 11, 6, 14, 59, 59)), '2026-12-06');
  const start = emptyLedger();
  const first = credit(start, {
    nonce: 'n1', points: 9, ts: now, kind: 'view', campaignId: 'c1',
  });
  assert.equal(first.accepted, true);
  assert.equal(first.awarded, 9);
  assert.equal(first.ledger.totalPoints, 9);
  assert.equal(pointsOn(first.ledger, now), 9);
  assert.equal(start.totalPoints, 0);

  const dup = credit(first.ledger, {
    nonce: 'n1', points: 9, ts: now, kind: 'view', campaignId: 'c1',
  });
  assert.equal(dup.accepted, false);
  assert.equal(dup.reason, 'duplicate');
  assert.equal(dup.ledger.totalPoints, 9);

  const near = credit({
    ...first.ledger,
    totalPoints: 298,
    byDay: { '2026-12-07': 298 },
  }, { nonce: 'n2', points: 9, ts: now, kind: 'view', campaignId: 'c1' });
  assert.equal(near.accepted, true);
  assert.equal(near.awarded, 2);
  assert.equal(near.ledger.byDay['2026-12-07'], 300);

  const capped = credit(near.ledger, {
    nonce: 'n3', points: 6, ts: now, kind: 'click', campaignId: 'c1',
  });
  assert.equal(capped.reason, 'cap');
  assert.equal(capped.ledger.totalPoints, near.ledger.totalPoints);
  assert.equal(DAILY_CAP, 300);
});

test('5초 유지와 시간당 횟수', () => {
  const base = {
    panelVisible: true, generating: true, shownAt: 1000, credited: false, now: 1000 + HOLD_MS,
  };
  assert.equal(viewEligible(base), true);
  assert.equal(viewEligible({ ...base, now: 1000 + HOLD_MS - 1 }), false);
  assert.equal(viewEligible({ ...base, panelVisible: false }), false);
  assert.equal(viewEligible({ ...base, generating: false }), false);
  assert.equal(viewEligible({ ...base, credited: true }), false);

  const ledger = {
    totalPoints: 6,
    byDay: { [kstDay(now)]: 6 },
    nonces: ['a'],
    events: [
      { kind: 'view', ts: now - 1000, nonce: 'a', campaignId: 'c', points: 6 },
      { kind: 'click', ts: now - 500, nonce: 'b', campaignId: 'c', points: 10 },
      { kind: 'view', ts: now - 60 * 60 * 1000 - 5, nonce: 'c', campaignId: 'c', points: 6 },
    ],
  };
  assert.deepEqual(canStartView(ledger, { maxPerHour: 2 }, now), { ok: true });
  assert.deepEqual(canStartView(ledger, { maxPerHour: 1 }, now), { ok: false, reason: 'hour' });
  assert.equal(canStartView({
    totalPoints: 300,
    byDay: { [kstDay(now)]: 300 },
    nonces: [],
    events: [],
  }, { maxPerHour: 30 }, now).reason, 'cap');
});

test('광고 선택은 카테고리, 최저 단가, 최근 본 광고, 기본 차단을 따른다', () => {
  const prefs = { floorKrwPerView: 0, blockedCategories: [], maxPerHour: 30 };
  const ledger = emptyLedger();
  const first = chooseAd({
    ads, category: 'dev.frontend', prefs, history: [], now, ledger,
  });
  assert.equal(first.reason, 'ok');
  assert.equal(first.ad.id, 'c_busan_fe');

  const next = chooseAd({
    ads,
    category: 'dev.frontend',
    prefs,
    history: [{ campaignId: 'c_busan_fe', ts: now - 1000 }],
    now,
    ledger,
  });
  // 입찰가 순: c_busan_fe(12,000) 다음은 c_busan_fe2(9,500) — 경매 순위가 입찰가 기준
  assert.equal(next.ad.id, 'c_busan_fe2');

  const pricey = chooseAd({
    ads,
    category: 'dev.frontend',
    prefs: { ...prefs, floorKrwPerView: 16 },
    history: [],
    now,
    ledger,
  });
  assert.equal(pricey.ad, null);
  assert.equal(pricey.reason, 'none');

  const safe = chooseAd({
    ads, category: 'general', prefs, history: [], now, ledger,
  });
  assert.notEqual(safe.ad.id, 'c_signal_bad');

  const blocked = chooseAd({
    ads,
    category: 'travel',
    prefs: { ...prefs, blockedCategories: ['travel'] },
    history: [],
    now,
    ledger,
  });
  assert.notEqual(blocked.ad?.category, 'travel');
});
