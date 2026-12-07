import { pickAd } from '../lib/pickAd.js';
import { canStartView } from './points.js';

export function usableAds(data) {
  if (!Array.isArray(data)) return [];
  return data.filter((a) => a && typeof a === 'object' && typeof a.id === 'string' && typeof a.title === 'string');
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
