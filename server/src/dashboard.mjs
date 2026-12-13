import { won } from './points.mjs';

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

export function bucketCategories(counts) {
  let other = 0;
  const rows = [];
  for (const [code, n] of counts) {
    if (n < 50) other += n;
    else rows.push({ code, name: code, count: n });
  }
  if (other > 0) rows.push({ code: 'other', name: '기타', count: other });
  rows.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
  return rows;
}

function wonText(jeon) {
  return new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 }).format(won(jeon));
}

export function dashboardModel(state, ads, names) {
  const byCampaign = new Map();
  const byCat = new Map();
  const dist = { userJeon: 0, providerJeon: 0, opsJeon: 0, grossJeon: 0, views: 0, clicks: 0 };
  for (const e of state.events) {
    const ad = ads.find((a) => a.id === e.campaignId);
    const cur = byCampaign.get(e.campaignId) || {
      id: e.campaignId,
      title: ad?.title || e.campaignId,
      advertiser: ad?.advertiser || '',
      views: 0,
      clicks: 0,
      grossJeon: 0,
    };
    if (e.kind === 'click') cur.clicks += 1;
    else cur.views += 1;
    cur.grossJeon += e.grossJeon;
    byCampaign.set(e.campaignId, cur);
    const code = ad?.category || 'unknown';
    const name = names[code] || code;
    byCat.set(name, (byCat.get(name) || 0) + 1);
    dist.userJeon += e.userJeon;
    dist.providerJeon += e.providerJeon;
    dist.opsJeon += e.opsJeon;
    dist.grossJeon += e.grossJeon;
    if (e.kind === 'click') dist.clicks += 1;
    else dist.views += 1;
  }
  const campaigns = [...byCampaign.values()].sort((a, b) => b.grossJeon - a.grossJeon);
  const auction = ads
    .filter((a) => !a.blocked)
    .map((a) => ({
      id: a.id,
      advertiser: a.advertiser || '',
      title: a.title || a.id,
      bidCpmKrw: a.auction?.bidCpmKrw ?? a.bidCpmKrw ?? 0,
      clearCpmKrw: a.auction?.clearCpmKrw ?? 0,
      rivalCount: a.auction?.rivalCount ?? 0,
    }))
    .sort((a, b) => b.clearCpmKrw - a.clearCpmKrw);
  const esc = state.escrow || null;
  const money = esc ? {
    pools: { user: esc.pools.user / 100, provider: esc.pools.provider / 100, ops: esc.pools.ops / 100 },
    accounts: Object.entries(esc.accounts).map(([advertiser, a]) => ({ advertiser, balance: a.balance / 100, deposited: a.deposited / 100 })),
    campaigns: Object.entries(esc.campaigns).map(([id, c]) => ({ id, advertiser: c.advertiser, allocated: c.allocated / 100, spent: c.spent / 100 })),
    providers: Object.entries(esc.providers).map(([surface, jeon]) => ({ surface, earned: jeon / 100 })),
  } : null;
  return { campaigns, categories: bucketCategories(byCat), dist, epochs: state.epochs, auction, money, invoiceCount: (state.invoices || []).length, exchanges: (state.redemptions || []).length };
}

function safeExplorer(url) {
  return typeof url === 'string' && url.startsWith('https://explorer.solana.com/') ? url : '';
}

function moneySection(money, invoiceCount, exchanges) {
  if (!money) return '';
  const fmt = (n) => n.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
  const rows = money.campaigns.map((c) => `<tr><td>${escapeHtml(c.id)}</td><td>${escapeHtml(c.advertiser)}</td><td class="num">${fmt(c.allocated)}원</td><td class="num">${fmt(c.spent)}원</td><td class="num">${fmt(c.allocated - c.spent)}원</td></tr>`).join('');
  const accts = money.accounts.map((a) => `<tr><td>${escapeHtml(a.advertiser)}</td><td class="num">${fmt(a.deposited)}원</td><td class="num">${fmt(a.balance)}원</td></tr>`).join('');
  const provs = money.providers.map((p) => `${escapeHtml(p.surface)} ${fmt(p.earned)}원`).join(' · ') || '없음';
  return `<h2>원화 에스크로(모의 결제)</h2>
  <p class="lead">광고주 예치금이 캠페인 예산으로 배정되고 정산마다 소진액이 빠진다. 풀 배분 60·20·20 — 사용자 풀 ${fmt(money.pools.user)}원(기프티콘 재원) · 파트너 풀 ${fmt(money.pools.provider)}원 · 운영 풀 ${fmt(money.pools.ops)}원. 파트너 수익: ${provs}. 세금계산서 ${invoiceCount}건 · 쿠폰 교환 ${exchanges}건. 결제·세금계산서·쿠폰 발급은 모의 어댑터다.</p>
  <table>
    <thead><tr><th>캠페인</th><th>광고주</th><th class="num">배정 예산</th><th class="num">소진</th><th class="num">잔여</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="5" class="empty">배정된 예산 없음</td></tr>'}</tbody>
  </table>
  <table>
    <thead><tr><th>광고주</th><th class="num">예치 합계</th><th class="num">미배정 잔액</th></tr></thead>
    <tbody>${accts || '<tr><td colspan="3" class="empty">예치 없음</td></tr>'}</tbody>
  </table>`;
}

function chainSection(chain, chainError) {
  if (!chain) {
    const text = chainError ? `체인을 읽지 못했습니다. ${chainError}` : '체인 상태를 조회하지 않았습니다.';
    return `<h2>체인 상태</h2><p class="lead">${escapeHtml(text)}</p>`;
  }
  const p = chain.params || {};
  const proposals = chain.proposals || [];
  const proposalRows = proposals.length
    ? proposals.map((row) => `<tr>
        <td class="num">${escapeHtml(row.id)}</td>
        <td class="num">${row.userBps}/${row.providerBps}/${row.opsBps}</td>
        <td class="num">${row.dailyCap}</td>
        <td class="mono">${escapeHtml((row.yes || []).join(','))}</td>
        <td class="mono">${escapeHtml((row.no || []).join(','))}</td>
        <td>${row.executed ? '실행됨' : '대기'}</td>
      </tr>`).join('')
    : '<tr><td colspan="6" class="empty">제안 없음</td></tr>';
  return `<h2>체인 상태</h2>
  <p class="lead">프로그램 <span class="mono">${escapeHtml(chain.programId || '')}</span> · ${escapeHtml(chain.cluster || '')} · ${escapeHtml(chain.rpc || '')}</p>
  <section class="cards">
    <div class="card"><span>사용자 bps</span><b>${escapeHtml(p.userBps ?? '—')}</b></div>
    <div class="card"><span>제공자 bps</span><b>${escapeHtml(p.providerBps ?? '—')}</b></div>
    <div class="card"><span>운영 bps</span><b>${escapeHtml(p.opsBps ?? '—')}</b></div>
    <div class="card"><span>하루 상한</span><b>${escapeHtml(p.dailyCap ?? '—')}</b></div>
  </section>
  <p class="lead">정산 키 <span class="mono">${escapeHtml(p.settler || '')}</span></p>
  <table>
    <thead><tr><th class="num">제안</th><th class="num">분배 bps</th><th class="num">상한</th><th>찬성</th><th>반대</th><th>상태</th></tr></thead>
    <tbody>${proposalRows}</tbody>
  </table>`;
}

export function renderDashboard(model) {
  const { campaigns, categories, dist, epochs, chain, chainError } = model;
  const auctionRows = (model.auction || []).map((a) => `<tr><td>${escapeHtml(a.advertiser)}</td><td>${escapeHtml(a.title)}</td><td class="num">${a.bidCpmKrw.toLocaleString('ko-KR')}원</td><td class="num"><b>${a.clearCpmKrw.toLocaleString('ko-KR')}원</b></td><td class="num">${a.rivalCount}곳</td></tr>`).join('');
  const campaignRows = campaigns.length
    ? campaigns.map((c) => `<tr>
        <td>${escapeHtml(c.advertiser)}</td>
        <td>${escapeHtml(c.title)}</td>
        <td class="num">${c.views}</td>
        <td class="num">${c.clicks}</td>
        <td class="num">${wonText(c.grossJeon)}원</td>
      </tr>`).join('')
    : '<tr><td colspan="5" class="empty">아직 노출이 없습니다.</td></tr>';

  const catRows = categories.length
    ? categories.map((c) => `<tr><td>${escapeHtml(c.name)}</td><td class="num">${c.count}</td></tr>`).join('')
    : '<tr><td colspan="2" class="empty">집계 없음</td></tr>';

  const epochRows = epochs.length
    ? epochs.map((e) => {
        const link = safeExplorer(e.explorer);
        const sig = e.signature ? escapeHtml(e.signature) : '—';
        const label = link && link.includes('cluster=custom') ? '테스트넷 탐색기' : 'devnet 탐색기';
        const href = link ? `<a href="${escapeHtml(link)}">${label}</a>` : '—';
        return `<tr>
          <td class="num">${e.epoch}</td>
          <td class="mono">${escapeHtml(e.root)}</td>
          <td>${escapeHtml(e.status || '')}</td>
          <td class="mono">${sig}</td>
          <td>${href}</td>
          <td>${escapeHtml(e.message || '')}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="6" class="empty">정산 기록 없음. POST /settle 로 구간을 닫습니다.</td></tr>';

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>잠깐 — 정산 대시보드</title>
  <style>
    :root { color-scheme: light; }
    body { margin: 0; font: 15px/1.5 "Apple SD Gothic Neo", sans-serif; background: #f4f1ea; color: #1c1915; }
    main { max-width: 980px; margin: 0 auto; padding: 28px 20px 64px; }
    h1 { font-size: 28px; margin: 0 0 4px; display: flex; align-items: center; gap: 10px; }
    .badge { font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
      background: #eef2fd; color: #1d3b8a; border: 1px solid #c8d4f5; }
    h2 { font-size: 18px; margin: 28px 0 8px; }
    p.lead { margin: 0 0 18px; color: #5c564c; }
    .cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
    .card { background: #fff; border: 1px solid #e4ded2; border-radius: 12px; padding: 12px 14px; }
    .card b { display: block; font-size: 20px; }
    .card span { color: #6b645a; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e4ded2; border-radius: 12px; overflow: hidden; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #eee7dc; text-align: left; vertical-align: top; }
    th { background: #faf7f2; font-size: 13px; color: #5c564c; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    td.mono { font-family: ui-monospace, monospace; font-size: 12px; word-break: break-all; }
    td.empty { color: #6b645a; }
    a { color: #0b5; }
    @media (max-width: 720px) { .cards { grid-template-columns: 1fr 1fr; } }
  </style>
</head>
<body>
<main>
  <h1>잠깐 정산 <span class="badge">${model.chain && model.chain.cluster ? escapeHtml(model.chain.cluster === 'devnet' ? 'devnet' : '로컬 테스트넷') : '로컬 테스트넷'}</span></h1>
  <p class="lead">광고비 분배 사용자 60 · 자리 제공자 20 · 운영 20. 카테고리는 50건 미만을 기타로 묶습니다. 주제 원문은 서버에 없습니다.</p>
  <section class="cards">
    <div class="card"><span>노출 / 클릭</span><b>${dist.views} / ${dist.clicks}</b></div>
    <div class="card"><span>사용자 60%</span><b>${wonText(dist.userJeon)}P</b></div>
    <div class="card"><span>제공자 20%</span><b>${wonText(dist.providerJeon)}원</b></div>
    <div class="card"><span>운영 20%</span><b>${wonText(dist.opsJeon)}원</b></div>
  </section>
  <p class="lead">지출 합계 ${wonText(dist.grossJeon)}원 = 사용자 + 제공자 + 운영.</p>
  <h2>실시간 입찰 경매</h2>
  <p class="lead">같은 카테고리를 노리는 캠페인끼리 자동 입찰. 낙찰가는 경쟁 캠페인의 최고 입찰가(차상위가)이며 자기 입찰가를 넘지 않습니다. 경쟁이 없으면 최저가 5,000원. 카테고리 수요가 높을수록 낙찰가가 오르고, 어떤 가격이든 배분 비율은 60·20·20으로 같습니다.</p>
  <table>
    <thead><tr><th>광고주</th><th>캠페인</th><th class="num">입찰가 CPM</th><th class="num">낙찰가 CPM</th><th class="num">경쟁 입찰</th></tr></thead>
    <tbody>${auctionRows}</tbody>
  </table>
  ${moneySection(model.money, model.invoiceCount, model.exchanges)}
  <h2>캠페인</h2>
  <table>
    <thead><tr><th>광고주</th><th>캠페인</th><th class="num">노출</th><th class="num">클릭</th><th class="num">지출</th></tr></thead>
    <tbody>${campaignRows}</tbody>
  </table>
  <h2>카테고리</h2>
  <table>
    <thead><tr><th>카테고리</th><th class="num">건수</th></tr></thead>
    <tbody>${catRows}</tbody>
  </table>
  ${chainSection(chain, chainError)}
  <h2>정산 기록</h2>
  <table>
    <thead><tr><th class="num">구간</th><th>머클 루트</th><th>상태</th><th>서명</th><th>탐색기</th><th>안내</th></tr></thead>
    <tbody>${epochRows}</tbody>
  </table>
</main>
</body>
</html>`;
}
