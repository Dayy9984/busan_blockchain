import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { userPoints } from '../../shared/pickAd.js';
import { bucketCategories, dashboardModel, renderDashboard } from '../src/dashboard.mjs';
import { splitClick, splitGross, splitView } from '../src/points.mjs';
import { boot, impression, post, repoRoot } from './helpers.mjs';

const ads = JSON.parse(readFileSync(new URL('../../shared/ads.sample.json', import.meta.url)));

test('분배 합계는 지출과 같고 사용자 몫은 공용 계산과 같다', () => {
  for (const ad of ads) {
    for (const kind of ['view', 'click']) {
      const split = kind === 'click' ? splitClick(ad) : splitView(ad);
      assert.equal(split.userJeon + split.providerJeon + split.opsJeon, split.grossJeon);
      assert.equal(split.userJeon / 100, userPoints(ad, kind));
      assert.ok(split.providerJeon >= 0 && split.opsJeon >= 0);
    }
  }
  for (let krw = 0; krw <= 500; krw += 1) {
    const split = splitGross(krw);
    assert.equal(split.userJeon + split.providerJeon + split.opsJeon, split.grossJeon);
    assert.ok(split.userJeon >= 0 && split.providerJeon >= 0 && split.opsJeon >= 0);
  }
});

test('하루 상한 300P를 넘기지 않고 다음 날 다시 적립된다', async () => {
  const app = await boot();
  try {
    const day = Date.parse('2026-12-07T03:00:00+09:00');
    let last = null;
    // 낙찰가 11,000원(CPM) 기준 사용자 몫은 회당 6.6P. 45회에 297P, 46회째에 3P만 채워 300P.
    for (let i = 0; i < 46; i += 1) {
      last = await post(app.base, '/impressions', impression({ ts: day }));
      assert.equal(last.status, 200, JSON.stringify(last.json));
    }
    assert.equal(last.json.todayPoints, 300);
    const blocked = await post(app.base, '/impressions', impression({ ts: day + 60_000 }));
    assert.equal(blocked.status, 409);
    assert.equal(blocked.json.error, '하루 상한 300P에 도달했습니다');
    const next = await post(app.base, '/impressions', impression({
      ts: Date.parse('2026-12-08T03:00:00+09:00'),
    }));
    assert.equal(next.status, 200);
    assert.equal(next.json.todayPoints, 6.6);
    const balance = await fetch(`${app.base}/balance/anon-test`).then((r) => r.json());
    assert.equal(balance.points, 306.6);
  } finally {
    await app.close();
  }
});

test('중복 nonce는 거절되고 포인트가 늘지 않는다', async () => {
  const app = await boot();
  try {
    const body = impression({ nonce: 'same-nonce' });
    const first = await post(app.base, '/impressions', body);
    const second = await post(app.base, '/impressions', body);
    assert.equal(first.status, 200);
    assert.equal(second.status, 409);
    assert.equal(second.json.error, '중복 nonce');
    const other = await post(app.base, '/impressions', impression({ anonId: 'other-person', nonce: 'same-nonce' }));
    assert.equal(other.status, 409);
    const balance = await fetch(`${app.base}/balance/${body.anonId}`).then((r) => r.json());
    assert.equal(balance.points, first.json.points);
  } finally {
    await app.close();
  }
});

test('카테고리 50건 미만은 기타로 묶고 화면은 이스케이프한다', () => {
  assert.deepEqual(
    bucketCategories(new Map([['취업·이직', 49], ['여행', 10]])).map((r) => [r.name, r.count]),
    [['기타', 59]],
  );
  const many = Array.from({ length: 50 }, () => ({
    campaignId: 'c_busan_fe',
    kind: 'view',
    userJeon: 1,
    providerJeon: 0,
    opsJeon: 0,
    grossJeon: 1,
  }));
  const few = Array.from({ length: 3 }, () => ({
    campaignId: 'c_busan_travel',
    kind: 'view',
    userJeon: 1,
    providerJeon: 0,
    opsJeon: 0,
    grossJeon: 1,
  }));
  const names = JSON.parse(readFileSync(new URL('../../shared/taxonomy.json', import.meta.url)))
    .reduce((acc, row) => { acc[row.code] = row.name; return acc; }, {});
  const model = dashboardModel(
    { events: [...many, ...few], epochs: [] },
    ads,
    names,
  );
  const byName = Object.fromEntries(model.categories.map((c) => [c.name, c.count]));
  assert.equal(byName['취업·이직'], 50);
  assert.equal(byName['기타'], 3);

  const html = renderDashboard({
    campaigns: [{ advertiser: '<b>', title: '<script>', views: 1, clicks: 0, grossJeon: 1500 }],
    categories: model.categories,
    dist: model.dist,
    epochs: [{
      epoch: 1,
      root: 'ab',
      status: '기록됨',
      signature: 'SIG',
      explorer: 'https://explorer.solana.com/tx/SIG?cluster=devnet',
      message: '기록',
    }],
  });
  assert.equal(html.includes('<script>'), false);
  assert.match(html, /explorer\.solana\.com\/tx\/SIG\?cluster=devnet/);
  assert.match(html, /기타/);
  assert.equal(repoRoot.endsWith('solana_hakbin'), true);
});
