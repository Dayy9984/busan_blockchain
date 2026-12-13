// 기프티콘 교환. 실서비스에서는 쿠폰 대행사(즐거운·기프티쇼 등) API가 실물 바코드를
// 발급한다. 지금은 대행사 발급을 흉내낸 코드를 만들고, 발급 원가는 에스크로의
// 사용자 풀(60%)에서 나간다. 유저가 충전하는 돈은 0원 — 포인트는 전부 무상 리워드라
// 선불업 등록 대상에서 빠지는 구조다.

export const COUPONS = [
  { sku: 'coffee-5000', name: '커피 기프티콘 5,000원권', costKrw: 5000 },
  { sku: 'cvs-10000', name: '편의점 상품권 10,000원권', costKrw: 10000 },
  { sku: 'ai-sub-30000', name: 'AI 구독료 지원 30,000원권', costKrw: 30000 },
];

export const MIN_EXCHANGE_KRW = 5000;

function spendableJeon(state, anonId) {
  let earned = 0;
  for (const e of state.events) if (e.anonId === anonId) earned += e.userJeon;
  let spent = 0;
  for (const r of state.redemptions || []) if (r.anonId === anonId) spent += r.amountJeon;
  return earned - spent;
}

export function listCoupons() {
  return { ok: true, coupons: COUPONS, minExchangeKrw: MIN_EXCHANGE_KRW };
}

export function exchangeCoupon(state, { anonId, sku }) {
  const id = typeof anonId === 'string' ? anonId.trim() : '';
  const coupon = COUPONS.find((c) => c.sku === (typeof sku === 'string' ? sku.trim() : ''));
  if (!id) return { status: 400, body: { ok: false, error: 'anonId가 필요합니다' } };
  if (!coupon) return { status: 404, body: { ok: false, error: '없는 상품입니다' } };
  const jeon = spendableJeon(state, id);
  const costJeon = coupon.costKrw * 100;
  if (jeon < MIN_EXCHANGE_KRW * 100) {
    return { status: 409, body: { ok: false, error: `교환은 ${MIN_EXCHANGE_KRW.toLocaleString('ko-KR')}P부터 가능합니다` } };
  }
  if (jeon < costJeon) {
    return { status: 409, body: { ok: false, error: `포인트가 부족합니다 (잔액 ${jeon / 100}P)` } };
  }
  // 실물 쿠폰 대신 모의 코드. 대행사 연동 시 이 자리에서 발급 API를 호출한다.
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const code = `GIFT-${coupon.sku.toUpperCase()}-${rand}`;
  const redemption = {
    anonId: id,
    sku: coupon.sku,
    name: coupon.name,
    amountJeon: costJeon,
    code,
    agency: 'mock-agency',
    ts: Date.now(),
  };
  const redemptions = [...(state.redemptions || []), redemption];
  // 에스크로 사용자 풀에서 쿠폰 원가 차감. 풀이 비어도 교환 자체는 막지 않는다(파일럿 운영비 처리).
  const escrow = state.escrow;
  const nextEscrow = escrow
    ? { ...escrow, pools: { ...escrow.pools, user: escrow.pools.user - costJeon } }
    : escrow;
  return {
    state: { ...state, redemptions, escrow: nextEscrow },
    status: 200,
    body: {
      ok: true,
      coupon: { sku: coupon.sku, name: coupon.name, code },
      spent: coupon.costKrw,
      remaining: (jeon - costJeon) / 100,
    },
  };
}

export function listExchanges(state, anonId) {
  const rows = (state.redemptions || []).filter((r) => r.anonId === anonId);
  return { ok: true, exchanges: rows };
}
