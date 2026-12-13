// 카테고리 수요 기반 세컨드 프라이스 경매.
// 같은 카테고리를 노리는 캠페인들이 실시간 입찰 경쟁을 벌이고,
// 낙찰가는 경쟁 캠페인의 최고 입찰가(차상위가). 자기 입찰가를 넘지 않는다.
// 경쟁이 없으면 최저 낙찰가(플로어). 서버는 주제를 모르므로 낙찰가는
// 캠페인만으로 결정돼야 한다 — 그래야 서버·기기가 같은 값을 검증할 수 있다.
export const FLOOR_CPM_KRW = 5000;

export function bidOf(ad) {
  return Number(ad?.bidCpmKrw ?? ad?.cpmKrw) || 0;
}

function sharesCategory(a, b) {
  const ca = a.categories || [a.category];
  const cb = new Set(b.categories || [b.category]);
  return ca.some((c) => cb.has(c));
}

// 캠페인 하나의 낙찰가와 경쟁 상황. 차단된 캠페인은 입찰자로 세지 않는다.
export function clearingFor(ad, all) {
  const bid = bidOf(ad);
  const rivals = all.filter((other) => other.id !== ad.id && !other.blocked && sharesCategory(ad, other));
  const topRivalBid = rivals.reduce((m, other) => Math.max(m, bidOf(other)), 0);
  const clearCpmKrw = Math.min(bid, Math.max(FLOOR_CPM_KRW, topRivalBid));
  return {
    clearCpmKrw,
    rivalCount: rivals.length,
    topRivalBid,
    bidCpmKrw: bid,
  };
}

// 카탈로그 전체에 낙찰가를 붙인 새 배열. 서버·확장·CLI가 같은 결과를 쓴다.
export function applyAuction(ads) {
  return ads.map((ad) => ({ ...ad, auction: clearingFor(ad, ads) }));
}

export function clearPriceKrw(ad) {
  const cpm = ad?.auction?.clearCpmKrw ?? bidOf(ad);
  return cpm / 1000;
}
