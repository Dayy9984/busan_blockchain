// 1P = 1원. 사용자 60% · 자리 제공자 20% · 운영 20%.
// 금액은 전(0.01원) 정수. shared/pickAd.js userPoints 와 사용자 몫 공식이 같다.
export const USER_RATE = 0.6;
export const PROVIDER_RATE = 0.2;
export const DAILY_CAP_JEON = 300 * 100;

export function won(jeon) {
  return jeon / 100;
}

export function splitGross(grossKrw) {
  const gross = Number(grossKrw) || 0;
  const grossJeon = Math.round(gross * 100);
  let userJeon = Math.round(gross * USER_RATE * 100);
  let providerJeon = Math.round(gross * PROVIDER_RATE * 100);
  let opsJeon = grossJeon - userJeon - providerJeon;
  if (opsJeon < 0) {
    providerJeon += opsJeon;
    opsJeon = 0;
  }
  if (providerJeon < 0) {
    userJeon += providerJeon;
    providerJeon = 0;
  }
  if (userJeon < 0) userJeon = 0;
  return {
    userJeon,
    providerJeon,
    opsJeon,
    grossJeon: userJeon + providerJeon + opsJeon,
  };
}

export function viewGrossKrw(ad) {
  return ((ad?.auction?.clearCpmKrw ?? ad?.bidCpmKrw ?? ad?.cpmKrw) || 0) / 1000;
}

export function splitView(ad) {
  return splitGross(viewGrossKrw(ad));
}

export function splitClick(ad) {
  return splitGross(ad.cpcKrw || 0);
}

// 남은 사용자 한도보다 크면 세 몫을 같은 비율로 줄인다. 합은 항상 맞다.
export function applyCap(split, remainingUserJeon) {
  if (split.userJeon <= remainingUserJeon) return { ...split, capped: false };
  if (remainingUserJeon <= 0) return { reject: true };
  const userJeon = remainingUserJeon;
  const providerJeon = Math.floor((split.providerJeon * remainingUserJeon) / split.userJeon);
  const opsJeon = Math.floor((split.opsJeon * remainingUserJeon) / split.userJeon);
  return {
    userJeon,
    providerJeon,
    opsJeon,
    grossJeon: userJeon + providerJeon + opsJeon,
    capped: true,
  };
}
