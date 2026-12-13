import { pickAd } from '../lib/pickAd.js';
import { applyAuction } from '../lib/auction.js';
import { canStartView } from './points.js';

export function usableAds(data) {
  if (!Array.isArray(data)) return [];
  const valid = data.filter((a) => a && typeof a === 'object' && typeof a.id === 'string' && typeof a.title === 'string');
  // 서버가 이미 경매를 적용했으면 그대로, 아니면 기기에서 같은 규칙으로 계산한다.
  return valid.length && valid[0].auction ? valid : applyAuction(valid);
}

export function chooseAd({ ads, category, prefs, history, now, ledger }) {
  const gate = canStartView(ledger, prefs, now);
  if (!gate.ok) return { ad: null, reason: gate.reason };
  const ad = pickAd(
    [...(ads || [])],
    category || 'general',
    prefs || {},
    history || [],
    'web',
    now,
  );
  return { ad: ad || null, reason: ad ? 'ok' : 'none' };
}
