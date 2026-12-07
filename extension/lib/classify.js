// 기기 안에서만 실행되는 주제 분류. 원문을 저장하거나 전송하지 않음.
import TAXONOMY from './taxonomy.js';

export { TAXONOMY };

export function classify(text, taxonomy = TAXONOMY) {
  const t = String(text || '').toLowerCase();
  let best = { category: 'general', score: 0 };
  for (const c of taxonomy) {
    let s = 0;
    for (const k of c.kw) if (t.includes(k.toLowerCase())) s += k.length >= 4 ? 2 : 1;
    if (s > best.score) best = { category: c.code, score: s };
  }
  return best;
}

export function categoryName(code, taxonomy = TAXONOMY) {
  return (taxonomy.find((c) => c.code === code) || { name: '일반' }).name;
}
