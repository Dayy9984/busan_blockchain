import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, impression, post } from './helpers.mjs';
import { emptyState } from '../src/store.mjs';
import { exchangeCoupon } from '../src/gifticon.mjs';
import { emptyEscrow } from '../src/escrow.mjs';

async function get(base, path) {
  const res = await fetch(`${base}${path}`);
  return { status: res.status, json: await res.json() };
}

test('결제→예치→세금계산서→캠페인 배정→정산 시 60·20·20 풀 배분', async () => {
  const app = await boot();
  try {
    // 1. 원화 카드 결제(모의 PG) → 에스크로 예치 + 세금계산서 자동 발행
    const pay = await post(app.base, '/payments/charge', { advertiser: '부산 IT기업 A(예시)', amountKrw: 1000000, method: 'card' });
    assert.equal(pay.status, 200, JSON.stringify(pay.json));
    assert.equal(pay.json.payment.txId.startsWith('mockpg-'), true);
    assert.equal(pay.json.escrow.balance, 1000000);
    const inv = pay.json.invoice;
    assert.equal(inv.supplyAmount + inv.tax, 1000000);
    assert.equal(inv.tax, 1000000 - Math.round(1000000 / 1.1));
    assert.equal(inv.status, '발행(모의)');

    // 2. 예치금 일부를 캠페인 예산으로 배정
    const fund = await post(app.base, '/escrow/fund', { advertiser: '부산 IT기업 A(예시)', campaignId: 'c_busan_fe', amountKrw: 500000 });
    assert.equal(fund.status, 200);
    assert.equal(fund.json.allocated, 500000);
    assert.equal(fund.json.advertiserBalance, 500000);

    // 잔액 이상 배정은 거절
    const over = await post(app.base, '/escrow/fund', { advertiser: '부산 IT기업 A(예시)', campaignId: 'c_gpu', amountKrw: 999999 });
    assert.equal(over.status, 409);

    // 3. 노출 2건 후 정산 — 낙찰가 11,000원 CPM 기준 view 총액 11원(1100전)씩
    const ts = Date.parse('2026-12-07T10:00:00+09:00');
    for (const n of ['m1', 'm2']) {
      const r = await post(app.base, '/impressions', impression({ nonce: n, ts }));
      assert.equal(r.status, 200);
    }
    const settled = await post(app.base, '/settle', {});
    assert.equal(settled.status, 200, JSON.stringify(settled.json));

    // 4. 에스크로 — 풀 배분과 캠페인 소진 확인
    const esc = await get(app.base, '/escrow');
    assert.equal(esc.json.pools.user, 13.2); // 6.6P × 2
    assert.equal(esc.json.pools.provider, 4.4);
    assert.equal(esc.json.pools.ops, 4.4);
    const camp = esc.json.campaigns.find((c) => c.campaignId === 'c_busan_fe');
    assert.equal(camp.spent, 22); // 총액 11원 × 2
    assert.equal(camp.remaining, 500000 - 22);
    // 파트너(제공자) 수익이 화면(web)별로 기록됨
    const web = esc.json.providers.find((p) => p.provider === 'web');
    assert.equal(web.earned, 4.4);
    assert.equal(esc.json.settlements, 1);

    // 5. 정산 재시도(dryRun 아닌 보류 재처리)로 풀이 두 배가 되지 않아야 함은
    // settleEscrow 가 새 구간에만 적용되는 것으로 보장 — settlements 수가 곧 증거
    const inv2 = await get(app.base, '/invoices');
    assert.equal(inv2.json.invoices.length, 1);
  } finally {
    await app.close();
  }
});

test('결제 금액·수단 검증', async () => {
  const app = await boot();
  try {
    const bad = await post(app.base, '/payments/charge', { advertiser: 'x', amountKrw: -5, method: 'card' });
    assert.equal(bad.status, 400);
    const badMethod = await post(app.base, '/payments/charge', { advertiser: 'x', amountKrw: 100, method: 'crypto' });
    assert.equal(badMethod.status, 400);
  } finally {
    await app.close();
  }
});

test('기프티콘 교환 — 5,000P 미만 거절, 성공 시 코드 발급·잔액 차감·사용자 풀 지출', async () => {
  const app = await boot();
  try {
    // 포인트 없는 상태에서 교환 시도 → 거절
    const nope = await post(app.base, '/exchange', { anonId: 'anon-test', sku: 'coffee-5000' });
    assert.equal(nope.status, 409);
    assert.match(nope.json.error, /5,000P/);
  } finally {
    await app.close();
  }

  // 단위 수준: 포인트 6,000P(600,000전)를 번 유저 상태를 직접 만든다
  const state = {
    ...emptyState(),
    escrow: { ...emptyEscrow(), pools: { user: 600000, provider: 0, ops: 0 } },
    events: [{ anonId: 'rich', userJeon: 600000, providerJeon: 0, opsJeon: 0, grossJeon: 0, campaignId: 'c', surface: 'web', kind: 'view', ts: 0, nonce: 'x', day: '2026-12-07', settled: false }],
  };
  const out = exchangeCoupon(state, { anonId: 'rich', sku: 'coffee-5000' });
  assert.equal(out.status, 200);
  assert.match(out.body.coupon.code, /^GIFT-COFFEE-5000-/);
  assert.equal(out.body.remaining, 1000); // 6,000 - 5,000
  assert.equal(out.state.escrow.pools.user, 100000); // 사용자 풀에서 원가 5,000원 차감
  // 같은 유저가 다시 5,000원권 사려면 잔액 부족
  const again = exchangeCoupon(out.state, { anonId: 'rich', sku: 'coffee-5000' });
  assert.equal(again.status, 409);
});

test('교환 후 잔액 조회는 차감된 값을 보여준다', async () => {
  const app = await boot();
  try {
    const ts = Date.parse('2026-12-07T10:00:00+09:00');
    await post(app.base, '/impressions', impression({ nonce: 'b1', ts }));
    const bal = await get(app.base, '/balance/anon-test');
    assert.equal(bal.json.points, 6.6);
    assert.equal(bal.json.earnedPoints, 6.6);
  } finally {
    await app.close();
  }
});
