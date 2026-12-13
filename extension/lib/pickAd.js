// 기기 안 광고 선택. 서버는 결과를 모름.
export const DEFAULT_BLOCKED = ['crypto.signal', 'gambling', 'loan'];

// 낙찰가(세컨드 프라이스) 우선, 없으면 입찰가. applyAuction 이후에는 항상 낙찰가.
export function viewPriceKrw(ad) { return ((ad.auction?.clearCpmKrw ?? ad.bidCpmKrw ?? ad.cpmKrw) || 0) / 1000; }
export function bidPriceKrw(ad) { return ((ad.bidCpmKrw ?? ad.cpmKrw) || 0) / 1000; }

export function pickAd(ads, category, prefs = {}, history = [], surface = 'web', now = Date.now()) {
  const floor = prefs.floorKrwPerView ?? 0;
  const blocked = new Set([...(prefs.blockedCategories || []), ...DEFAULT_BLOCKED]);
  const recent = new Set(history.filter((h) => now - h.ts < 10 * 60 * 1000).map((h) => h.campaignId));
  const ok = ads.filter((a) => !a.blocked && (a.surfaces || ['web', 'cli']).includes(surface)
    && !blocked.has(a.category) && viewPriceKrw(a) >= floor);
  const rank = (a) => ((a.categories || [a.category]).includes(category) ? 1e6 : 0) + bidPriceKrw(a);
  const sorted = ok.sort((a, b) => rank(b) - rank(a));
  return sorted.find((a) => !recent.has(a.id)) || sorted[0] || null;
}

// 1P = 1원. 사용자 60%.
export const SPLIT = { user: 0.6, provider: 0.2, ops: 0.2 };
export function userPoints(ad, kind = 'view') {
  const krw = kind === 'click' ? ad.cpcKrw || 0 : viewPriceKrw(ad);
  return Math.round(krw * SPLIT.user * 100) / 100;
}
