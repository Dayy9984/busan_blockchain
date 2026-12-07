import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../src/http.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = join(here, '..', '..');

let nonceSeq = 0;

export function impression(over = {}) {
  nonceSeq += 1;
  return {
    anonId: 'anon-test',
    campaignId: 'c_busan_fe',
    surface: 'web',
    kind: 'view',
    ts: Date.parse('2026-12-07T10:00:00+09:00'),
    nonce: `n-${nonceSeq}`,
    ...over,
  };
}

export async function boot(extra = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'jamkkan-'));
  const server = await createServer({
    dataFile: join(dir, 'ledger.json'),
    adsFile: join(repoRoot, 'shared', 'ads.sample.json'),
    taxonomyFile: join(repoRoot, 'shared', 'taxonomy.json'),
    port: 0,
    host: '127.0.0.1',
    ...extra,
  });
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    server,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

export async function post(base, path, body) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  return { status: res.status, json };
}
