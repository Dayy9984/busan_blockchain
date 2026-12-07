// AI 화면 위에 띄우는 잠깐 광고 레이어. 사이트 DOM을 고치지 않고 우리 섀도 루트만 붙였다 뗀다.
const CSS = `
:host { all: initial; }
.wrap { position: fixed; right: 24px; bottom: 120px; z-index: 2147483646; width: 340px;
  font-family: 'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
  transform: translateY(16px) scale(.97); opacity: 0; transition: opacity .35s ease, transform .45s cubic-bezier(.2,.9,.25,1.2); pointer-events: none; }
.wrap.on { opacity: 1; transform: none; pointer-events: auto; }
.card { position: relative; border-radius: 22px; padding: 12px; color: #16202D;
  background: linear-gradient(135deg, rgba(255,255,255,.62), rgba(255,255,255,.28));
  backdrop-filter: blur(22px) saturate(180%); -webkit-backdrop-filter: blur(22px) saturate(180%);
  border: 1px solid rgba(255,255,255,.65);
  box-shadow: 0 1px 0 rgba(255,255,255,.9) inset, 0 -1px 0 rgba(0,0,0,.05) inset, 0 18px 50px rgba(22,32,45,.22); overflow: hidden; }
.card::before { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
  background: radial-gradient(120% 60% at 0% 0%, rgba(255,255,255,.7), transparent 55%); }
.top { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: #4F5B6E; margin: 2px 4px 10px; }
.dot { width: 8px; height: 8px; border-radius: 4px; background: #2E58BD; animation: p 1.2s ease-in-out infinite; }
@keyframes p { 50% { opacity: .35; transform: scale(.8); } }
.tag { margin-left: auto; padding: 3px 8px; border-radius: 999px; background: rgba(46,88,189,.12); color: #23469C; }
img { display: block; width: 100%; aspect-ratio: 1200/628; object-fit: cover; border-radius: 14px; }
.adv { font-size: 12px; color: #4F5B6E; margin: 10px 4px 2px; }
.ttl { font-size: 15px; font-weight: 700; margin: 0 4px; line-height: 1.35; }
.body { font-size: 13px; color: #2F3A4B; margin: 4px 4px 0; }
.row { display: flex; align-items: center; gap: 10px; margin: 12px 4px 4px; }
.bar { flex: 1; height: 6px; border-radius: 3px; background: rgba(22,32,45,.1); overflow: hidden; }
.bar i { display: block; height: 100%; width: 0; background: #2E58BD; border-radius: 3px; }
.pt { font-size: 12px; font-weight: 700; color: #2F3A4B; min-width: 64px; text-align: right; }
.pt.ok { color: #1D3B8A; }
a { all: unset; cursor: pointer; font-size: 13px; font-weight: 700; padding: 7px 14px; border-radius: 999px;
  background: rgba(255,255,255,.75); border: 1px solid rgba(255,255,255,.9); box-shadow: 0 4px 14px rgba(22,32,45,.12); }
.note { font-size: 11px; color: #4F5B6E; margin: 8px 4px 0; }
`;

let host = null;
let els = null;
let timer = 0;

function mount() {
  if (host) return;
  host = document.createElement('jamkkan-overlay');
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = CSS;
  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  wrap.innerHTML = `<div class="card"><div class="top"><span class="dot"></span><span>AI가 생각하는 동안 · 잠깐 광고</span><span class="tag"></span></div>
    <img alt=""><div class="adv"></div><div class="ttl"></div><div class="body"></div>
    <div class="row"><div class="bar"><i></i></div><span class="pt"></span><a target="_blank" rel="noreferrer">열기</a></div>
    <div class="note">주제는 기기 안에서만 판단하며 대화 내용은 전송되지 않습니다.</div></div>`;
  root.append(style, wrap);
  document.documentElement.append(host);
  els = { wrap, tag: wrap.querySelector('.tag'), img: wrap.querySelector('img'), adv: wrap.querySelector('.adv'),
    ttl: wrap.querySelector('.ttl'), body: wrap.querySelector('.body'), bar: wrap.querySelector('.bar i'),
    pt: wrap.querySelector('.pt'), link: wrap.querySelector('a') };
}

export function renderOverlay(msg) {
  try {
    if (!msg || msg.type !== 'JAMKKAN_OVERLAY') return;
    if (!msg.show || !msg.ad) {
      if (els) els.wrap.classList.remove('on');
      clearInterval(timer);
      return;
    }
    mount();
    const { ad } = msg;
    els.tag.textContent = msg.categoryName || '';
    if (ad.image) { els.img.src = ad.image; els.img.style.display = ''; } else els.img.style.display = 'none';
    els.adv.textContent = ad.advertiser || '';
    els.ttl.textContent = ad.title || '';
    els.body.textContent = ad.body || '';
    if (/^https?:/.test(msg.url || '')) els.link.href = msg.url; else els.link.removeAttribute('href');
    clearInterval(timer);
    const tick = () => {
      const p = msg.credited ? 1 : msg.shownAt ? Math.min(1, (Date.now() - msg.shownAt) / (msg.holdMs || 5000)) : 0;
      els.bar.style.width = `${Math.round(p * 100)}%`;
      els.pt.textContent = msg.credited ? `적립 · 오늘 ${msg.todayPoints}P` : `${Math.max(0, Math.ceil((1 - p) * (msg.holdMs || 5000) / 1000))}초 후 적립`;
      els.pt.classList.toggle('ok', Boolean(msg.credited));
    };
    tick();
    timer = setInterval(tick, 200);
    requestAnimationFrame(() => els.wrap.classList.add('on'));
  } catch {
    // 화면 레이어 실패는 사이트 사용을 막지 않는다.
  }
}
