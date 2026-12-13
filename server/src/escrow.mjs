// 원화 에스크로 장부. 단위는 전(0.01원). 화면 표시는 원으로 나눈다.
// 광고주가 예치한 돈은 캠페인 예산으로 배정되고, 정산 구간마다 실제 소진액만큼
// 빠져나가 사용자 풀 60 · 파트너(제공자) 풀 20 · 운영 풀 20 으로 나뉜다.
// 사용자 풀은 포인트 교환(기프티콘) 재원이 된다.

export function emptyEscrow() {
  return {
    accounts: {}, // advertiser → { deposited, balance }
    campaigns: {}, // campaignId → { advertiser, allocated, spent }
    pools: { user: 0, provider: 0, ops: 0 },
    providers: {}, // surface('web'|'cli') → 누적 수익. MVP는 화면이 곧 파트너
    settlements: [],
  };
}

function won(jeon) {
  return jeon / 100;
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

export function deposit(state, { advertiser, amountKrw }) {
  const adv = typeof advertiser === 'string' ? advertiser.trim() : '';
  const jeon = num(amountKrw * 100);
  if (!adv) return { status: 400, body: { ok: false, error: '광고주가 필요합니다' } };
  if (!jeon) return { status: 400, body: { ok: false, error: '금액이 올바르지 않습니다' } };
  const escrow = state.escrow || emptyEscrow();
  const cur = escrow.accounts[adv] || { deposited: 0, balance: 0 };
  const accounts = { ...escrow.accounts, [adv]: { deposited: cur.deposited + jeon, balance: cur.balance + jeon } };
  return {
    state: { ...state, escrow: { ...escrow, accounts } },
    status: 200,
    body: { ok: true, advertiser: adv, balance: won(accounts[adv].balance), deposited: won(accounts[adv].deposited) },
  };
}

export function fundCampaign(state, { advertiser, campaignId, amountKrw }) {
  const adv = typeof advertiser === 'string' ? advertiser.trim() : '';
  const cid = typeof campaignId === 'string' ? campaignId.trim() : '';
  const jeon = num(amountKrw * 100);
  if (!adv || !cid) return { status: 400, body: { ok: false, error: '광고주와 캠페인이 필요합니다' } };
  if (!jeon) return { status: 400, body: { ok: false, error: '금액이 올바르지 않습니다' } };
  const escrow = state.escrow || emptyEscrow();
  const acct = escrow.accounts[adv];
  if (!acct || acct.balance < jeon) return { status: 409, body: { ok: false, error: '에스크로 잔액이 부족합니다' } };
  const camp = escrow.campaigns[cid] || { advertiser: adv, allocated: 0, spent: 0 };
  if (camp.advertiser !== adv) return { status: 409, body: { ok: false, error: '다른 광고주의 캠페인입니다' } };
  const accounts = { ...escrow.accounts, [adv]: { ...acct, balance: acct.balance - jeon } };
  const campaigns = { ...escrow.campaigns, [cid]: { ...camp, allocated: camp.allocated + jeon } };
  return {
    state: { ...state, escrow: { ...escrow, accounts, campaigns } },
    status: 200,
    body: {
      ok: true,
      campaignId: cid,
      allocated: won(campaigns[cid].allocated),
      advertiserBalance: won(accounts[adv].balance),
    },
  };
}

// 정산 확정 시 호출. 구간 이벤트를 캠페인별로 모아 예산에서 깎고 세 풀에 나눈다.
// 배분 비율은 포인트 분배와 같은 60 · 20 · 20.
export function settleEscrow(state, epoch, events) {
  const escrow = state.escrow || emptyEscrow();
  const byCampaign = new Map();
  for (const e of events) {
    const cur = byCampaign.get(e.campaignId) || { grossJeon: 0, userJeon: 0, providerJeon: 0, opsJeon: 0, surfaces: Object.create(null) };
    cur.grossJeon += e.grossJeon;
    cur.userJeon += e.userJeon;
    cur.providerJeon += e.providerJeon;
    cur.opsJeon += e.opsJeon;
    cur.surfaces[e.surface] = (cur.surfaces[e.surface] || 0) + e.providerJeon;
    byCampaign.set(e.campaignId, cur);
  }
  const campaigns = { ...escrow.campaigns };
  const pools = { ...escrow.pools };
  const providers = { ...escrow.providers };
  const rows = [];
  for (const [cid, spend] of byCampaign) {
    const camp = campaigns[cid] || { advertiser: '', allocated: 0, spent: 0 };
    // 예산 미배정 캠페인(샘플 광고)은 장부상 마이너스를 허용하지 않고 부족분을 표시한다.
    const covered = Math.min(spend.grossJeon, Math.max(0, camp.allocated - camp.spent));
    campaigns[cid] = { ...camp, spent: camp.spent + covered };
    pools.user += spend.userJeon;
    pools.provider += spend.providerJeon;
    pools.ops += spend.opsJeon;
    for (const [surface, jeon] of Object.entries(spend.surfaces)) {
      providers[surface] = (providers[surface] || 0) + jeon;
    }
    rows.push({
      campaignId: cid,
      grossJeon: spend.grossJeon,
      coveredJeon: covered,
      uncoveredJeon: spend.grossJeon - covered,
    });
  }
  const record = { epoch, rows, ts: Date.now() };
  return {
    ...state,
    escrow: {
      ...escrow,
      campaigns,
      pools,
      providers,
      settlements: [...escrow.settlements, record],
    },
  };
}

export function publicEscrow(state) {
  const escrow = state.escrow || emptyEscrow();
  const accounts = Object.entries(escrow.accounts).map(([advertiser, a]) => ({
    advertiser,
    deposited: won(a.deposited),
    balance: won(a.balance),
    inCampaigns: won(a.deposited - a.balance),
  }));
  const campaigns = Object.entries(escrow.campaigns).map(([id, c]) => ({
    campaignId: id,
    advertiser: c.advertiser,
    allocated: won(c.allocated),
    spent: won(c.spent),
    remaining: won(c.allocated - c.spent),
  }));
  const providers = Object.entries(escrow.providers).map(([surface, jeon]) => ({ provider: surface, earned: won(jeon) }));
  return {
    ok: true,
    accounts,
    campaigns,
    pools: { user: won(escrow.pools.user), provider: won(escrow.pools.provider), ops: won(escrow.pools.ops) },
    providers,
    settlements: escrow.settlements.length,
  };
}
