import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { classify } from './classify.js';
import { pickAd, userPoints } from './pickAd.js';
import { applyAuction, clearingFor, FLOOR_CPM_KRW } from './auction.js';
const ads = JSON.parse(readFileSync(new URL('./ads.sample.json', import.meta.url)));
assert.equal(classify('React 컴포넌트 tailwind로 고쳐줘').category, 'dev.frontend');
assert.equal(classify('자기소개서 면접 준비').category, 'career.job');
assert.equal(classify('안녕').category, 'general');
const a = pickAd(ads, 'dev.frontend', {}, [], 'cli');
assert.ok(a.categories.includes('dev.frontend'));
assert.notEqual(pickAd(ads, 'general', {}, [], 'web').id, 'c_signal_bad');
assert.equal(userPoints({ cpmKrw: 10000 }), 6);

// 경매: 차상위가 낙찰 · 자기 입찰가 상한 · 무경쟁 플로어 · 차단 캠페인은 입찰자에서 제외
{
  const duo = [
    { id: 'hi', bidCpmKrw: 10000, categories: ['x'] },
    { id: 'lo', bidCpmKrw: 8500, categories: ['x'] },
  ];
  const priced = applyAuction(duo);
  assert.equal(priced.find((a) => a.id === 'hi').auction.clearCpmKrw, 8500, '최고 입찰자는 차상위가로 낙찰');
  assert.equal(priced.find((a) => a.id === 'lo').auction.clearCpmKrw, 8500, '낙찰가는 자기 입찰가를 넘지 않음');
  const solo = applyAuction([{ id: 'only', bidCpmKrw: 10000, categories: ['y'] }]);
  assert.equal(solo[0].auction.clearCpmKrw, FLOOR_CPM_KRW, '경쟁 없으면 플로어');
  const blockedRival = applyAuction([
    { id: 'a1', bidCpmKrw: 10000, categories: ['z'] },
    { id: 'bad', bidCpmKrw: 99999, categories: ['z'], blocked: true },
  ]);
  assert.equal(blockedRival.find((a) => a.id === 'a1').auction.clearCpmKrw, FLOOR_CPM_KRW, '차단 캠페인의 입찰은 경쟁으로 세지 않음');
  // 실제 카탈로그: GPU 카테고리(수요 높음)가 무경쟁 카테고리보다 비쌈
  const real = applyAuction(ads);
  const gpu = real.find((a) => a.id === 'c_gpu');
  const mobile = real.find((a) => a.id === 'c_mobile');
  assert.ok(gpu.auction.clearCpmKrw > mobile.auction.clearCpmKrw, '카테고리 수요가 단가를 올림');
  assert.equal(clearingFor(real.find((a) => a.id === 'c_gpu'), real).clearCpmKrw, 13000);
}
console.log('shared ok');
