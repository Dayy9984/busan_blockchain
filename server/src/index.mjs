import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './http.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const serverRoot = join(here, '..');
const repoRoot = join(serverRoot, '..');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 47800);

const server = await createServer({
  host,
  port,
  dataFile: process.env.JAMKKAN_DATA || join(serverRoot, 'data', 'ledger.json'),
  adsFile: process.env.JAMKKAN_ADS || join(repoRoot, 'shared', 'ads.sample.json'),
  taxonomyFile: process.env.JAMKKAN_TAXONOMY || join(repoRoot, 'shared', 'taxonomy.json'),
});

console.log(`잠깐 서버 http://${host}:${port}`);
console.log(`대시보드 http://${host}:${port}/dashboard`);
server.on('error', (err) => {
  console.error(err);
  process.exit(1);
});
