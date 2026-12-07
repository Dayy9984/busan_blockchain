import { createServer as createHttp } from 'node:http';
import { readFileSync } from 'node:fs';
import { balanceOf, planEpoch, publicEpoch, recordImpression } from './ledger.mjs';
import { createStore } from './store.mjs';
import { dashboardModel, renderDashboard } from './dashboard.mjs';
import { recordSettlement } from '../../solana/settle.mjs';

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
    commit({ ...state, events, epochs });
  }

  return {
    status: 200,
    body: { ok: true, ...publicEpoch(rec), proofs: planned.proofs },
  };
}

export function createApp(opts) {
  const store = opts.store || createStore(opts.dataFile);
  const names = categoryNames(opts.taxonomyFile);
  const settleFn = opts.settle || recordSettlement;

  async function handle(req, res) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      res.end();
      return;
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && url.pathname === '/ads') {
        return send(res, 200, loadJson(opts.adsFile));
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
        const ads = loadJson(opts.adsFile);
        const html = renderDashboard(dashboardModel(store.snapshot(), ads, names));
        return send(res, 200, html, 'html');
      }
      if (req.method === 'POST' && url.pathname === '/impressions') {
        const raw = await readBody(req);
        const result = await store.exclusive((state, commit) => {
          const out = recordImpression(state, loadJson(opts.adsFile), raw);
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
