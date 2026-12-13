import { createServer as createHttp } from 'node:http';
import { applyAuction } from '../../shared/auction.js';
import { readFileSync } from 'node:fs';
import { balanceOf, planEpoch, publicEpoch, recordImpression } from './ledger.mjs';
import { createStore } from './store.mjs';
import { dashboardModel, renderDashboard } from './dashboard.mjs';
import { settleRecorded } from '../../solana/settle.mjs';
import { defaultChain } from './chain.mjs';
import { latestProofFor } from './proof.mjs';
import { deposit, fundCampaign, publicEscrow, settleEscrow } from './escrow.mjs';
import { createPg } from './payments.mjs';
import { issueInvoice, listInvoices } from './invoices.mjs';
import { exchangeCoupon, listCoupons, listExchanges } from './gifticon.mjs';

function loadJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function categoryNames(file) {
  const names = Object.create(null);
  for (const row of loadJson(file)) names[row.code] = row.name;
  return names;
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': 'no-store',
};

function send(res, status, body, type) {
  const json = type !== 'html';
  const payload = json ? JSON.stringify(body) : body;
  res.writeHead(status, {
    ...CORS,
    'content-type': json ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on('data', (c) => {
      n += c.length;
      if (n > 65536) {
        reject(Object.assign(new Error('too big'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (!n) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('bad json'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

async function settle(state, body, settleFn, commit) {
  const dryRun = Boolean(body.dryRun);
  const retryEpoch = body.retryEpoch;
  let pending = null;
  if (retryEpoch != null) {
    pending = state.epochs.find((e) => e.epoch === Number(retryEpoch) && e.status === '기록 보류');
    if (!pending) return { status: 404, body: { ok: false, error: '보류 중인 구간이 없습니다' } };
  }

  const open = state.events.filter((e) => !e.settled);
  if (!pending) {
    const last = state.epochs[state.epochs.length - 1];
    if (last && last.status === '기록 보류') pending = last;
  }
  if (!pending && open.length === 0) {
    return { status: 400, body: { ok: false, error: '정산할 내역이 없습니다' } };
  }

  const planned = pending
    ? { epoch: pending.epoch, root: pending.root, totals: pending.totals, proofs: pending.proofs || [] }
    : planEpoch(state, open);

  const chain = await settleFn({
    epoch: planned.epoch,
    root: planned.root,
    user: planned.totals.userJeon,
    provider: planned.totals.providerJeon,
    ops: planned.totals.opsJeon,
    dryRun,
  });

  const rec = {
    epoch: planned.epoch,
    root: planned.root,
    totals: planned.totals,
    proofs: planned.proofs,
    signature: chain.signature,
    status: chain.status,
    explorer: chain.explorer,
    memo: chain.memo,
    message: chain.message,
    pubkey: chain.pubkey || null,
    ts: Date.now(),
  };

  if (!dryRun) {
    const nonces = new Set(open.map((e) => e.nonce));
    const events = pending
      ? state.events
      : state.events.map((e) => (nonces.has(e.nonce) ? { ...e, settled: true, epoch: planned.epoch } : e));
    const epochs = pending
      ? state.epochs.map((e) => (e.epoch === pending.epoch ? rec : e))
      : [...state.epochs, rec];
    let committed = { ...state, events, epochs };
    if (!pending) {
      // 새 구간만 에스크로 정산. 재시도(기록 보류분)는 첫 커밋 때 이미 반영됐다.
      const settledEvents = open;
      committed = settleEscrow(committed, planned.epoch, settledEvents);
    }
    commit(committed);
  }

  return {
    status: 200,
    body: { ok: true, ...publicEpoch(rec), proofs: planned.proofs },
  };
}

export function createApp(opts) {
  const store = opts.store || createStore(opts.dataFile);
  const names = categoryNames(opts.taxonomyFile);
  const settleFn = opts.settle || settleRecorded;
  const chain = opts.chain || defaultChain();
  const pg = opts.pg || createPg();

  async function handle(req, res) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      res.end();
      return;
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && url.pathname === '/ads') {
        return send(res, 200, applyAuction(loadJson(opts.adsFile)));
      }
      if (req.method === 'GET' && url.pathname === '/epochs') {
        const epochs = store.snapshot().epochs.map(publicEpoch);
        return send(res, 200, epochs);
      }
      const balance = url.pathname.match(/^\/balance\/([^/]+)$/);
      if (req.method === 'GET' && balance) {
        const anonId = decodeURIComponent(balance[1]);
        return send(res, 200, balanceOf(store.snapshot(), anonId, Date.now()));
      }
      if (req.method === 'GET' && url.pathname === '/dashboard') {
        const ads = applyAuction(loadJson(opts.adsFile));
        const model = dashboardModel(store.snapshot(), ads, names);
        let chainState = null;
        let chainError = '';
        try {
          chainState = await chain.read();
        } catch (err) {
          chainError = err.message || '체인을 읽지 못했습니다';
        }
        const html = renderDashboard({ ...model, chain: chainState, chainError });
        return send(res, 200, html, 'html');
      }
      if (req.method === 'GET' && url.pathname === '/chain') {
        try {
          return send(res, 200, await chain.read());
        } catch (err) {
          const status = err.status || 503;
          return send(res, status, { ok: false, error: err.message || '체인을 읽지 못했습니다' });
        }
      }
      const proofPath = url.pathname.match(/^\/proof\/([^/]+)$/);
      if (req.method === 'GET' && proofPath) {
        const anonId = decodeURIComponent(proofPath[1]);
        const found = latestProofFor(store.snapshot(), anonId);
        if (found.error) return send(res, found.status, { ok: false, error: found.error });
        return send(res, 200, {
          ...found.body,
          programId: chain.config.programId,
          rpc: chain.config.rpc,
        });
      }
      if (req.method === 'POST' && url.pathname === '/impressions') {
        const raw = await readBody(req);
        const result = await store.exclusive((state, commit) => {
          const out = recordImpression(state, applyAuction(loadJson(opts.adsFile)), raw);
          if (out.state) commit(out.state);
          return out;
        });
        return send(res, result.status, result.body);
      }
      if (req.method === 'POST' && url.pathname === '/settle') {
        const raw = await readBody(req);
        if (url.searchParams.get('dryRun') === '1') raw.dryRun = true;
        const result = await store.exclusive((state, commit) => settle(state, raw, settleFn, commit));
        return send(res, result.status, result.body);
      }
      if (req.method === 'POST' && url.pathname === '/claim-tx') {
        const raw = await readBody(req);
        const anonId = typeof raw.anonId === 'string' ? raw.anonId.trim() : '';
        const wallet = typeof raw.wallet === 'string' ? raw.wallet.trim() : '';
        if (!anonId || !wallet) return send(res, 400, { ok: false, error: 'anonId 와 wallet 이 필요합니다' });
        const found = latestProofFor(store.snapshot(), anonId);
        if (found.error) return send(res, found.status, { ok: false, error: found.error });
        let latest;
        try {
          latest = await chain.blockhash();
        } catch (err) {
          return send(res, 503, { ok: false, error: `최근 블록 해시를 읽지 못했습니다. ${err.message}` });
        }
        try {
          const feePayer = typeof chain.settlerPublicKey === 'function' ? chain.settlerPublicKey() : undefined;
          const built = chain.buildClaimTx({
            wallet,
            epoch: found.body.epoch,
            anonHash: found.body.anonHash,
            amount: found.body.amount,
            proof: found.body.proof,
            recentBlockhash: latest.blockhash,
            feePayer,
          });
          return send(res, 200, {
            ok: true,
            ...built,
            lastValidBlockHeight: latest.lastValidBlockHeight,
            epoch: found.body.epoch,
            amount: found.body.amount,
            anonHash: found.body.anonHash,
            programId: chain.config.programId,
            rpc: chain.config.rpc,
          });
        } catch (err) {
          return send(res, 400, { ok: false, error: err.message || '청구 거래를 만들지 못했습니다' });
        }
      }
      if (req.method === 'POST' && url.pathname === '/claim-submit') {
        const raw = await readBody(req);
        const tx = typeof raw.tx === 'string' ? raw.tx.trim() : '';
        if (!tx) return send(res, 400, { ok: false, error: 'tx 가 필요합니다' });
        if (typeof chain.submitClaim !== 'function') {
          return send(res, 503, { ok: false, error: '청구 제출을 지원하지 않습니다' });
        }
        try {
          return send(res, 200, await chain.submitClaim(tx));
        } catch (err) {
          const status = err.status || 503;
          return send(res, status, { ok: false, error: err.message || '청구 거래를 보내지 못했습니다' });
        }
      }
      if (req.method === 'POST' && url.pathname === '/payments/charge') {
        const raw = await readBody(req);
        let receipt;
        try {
          receipt = await pg.charge({ amountKrw: raw.amountKrw, method: raw.method || 'card', orderId: raw.orderId });
        } catch (err) {
          return send(res, err.status || 502, { ok: false, error: err.message || '결제 승인 실패' });
        }
        const result = await store.exclusive((state, commit) => {
          const dep = deposit(state, { advertiser: raw.advertiser, amountKrw: receipt.amountKrw });
          if (!dep.state) return { status: dep.status, body: dep.body };
          const inv = issueInvoice(dep.state, { advertiser: raw.advertiser, amountKrw: receipt.amountKrw, orderId: receipt.orderId });
          commit(inv.state || dep.state);
          return { status: 200, body: { ok: true, payment: receipt, escrow: dep.body, invoice: inv.body.invoice } };
        });
        return send(res, result.status, result.body);
      }
      if (req.method === 'POST' && url.pathname === '/escrow/fund') {
        const raw = await readBody(req);
        const result = await store.exclusive((state, commit) => {
          const out = fundCampaign(state, raw);
          if (out.state) commit(out.state);
          return out;
        });
        return send(res, result.status, result.body);
      }
      if (req.method === 'GET' && url.pathname === '/escrow') {
        return send(res, 200, publicEscrow(store.snapshot()));
      }
      if (req.method === 'GET' && url.pathname === '/invoices') {
        return send(res, 200, listInvoices(store.snapshot()));
      }
      if (req.method === 'GET' && url.pathname === '/coupons') {
        return send(res, 200, listCoupons());
      }
      if (req.method === 'POST' && url.pathname === '/exchange') {
        const raw = await readBody(req);
        const result = await store.exclusive((state, commit) => {
          const out = exchangeCoupon(state, raw);
          if (out.state) commit(out.state);
          return out;
        });
        return send(res, result.status, result.body);
      }
      const exchanges = url.pathname.match(/^\/exchange\/([^/]+)$/);
      if (req.method === 'GET' && exchanges) {
        return send(res, 200, listExchanges(store.snapshot(), decodeURIComponent(exchanges[1])));
      }
      return send(res, 404, { ok: false, error: '없는 경로' });
    } catch (err) {
      const status = err.status || 500;
      const error = status === 413 ? '요청이 너무 큽니다' : status === 400 ? 'JSON이 올바르지 않습니다' : '서버 오류';
      if (status === 500) console.error(err);
      return send(res, status, { ok: false, error });
    }
  }

  return { handle, store };
}

export function createServer(opts) {
  const app = createApp(opts);
  const server = createHttp((req, res) => {
    app.handle(req, res);
  });
  const host = opts.host || '127.0.0.1';
  const port = opts.port ?? 47800;
  return new Promise((resolve) => {
    server.listen(port, host, () => resolve(server));
  });
}
