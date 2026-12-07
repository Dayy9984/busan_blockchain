import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Connection } from '@solana/web3.js';

export const LOCALNET_RPC = 'http://127.0.0.1:18899';
export const LOCALNET_FAUCET_PORT = 19900;
export const DEVNET_RPC = 'https://api.devnet.solana.com';

const solanaDir = join(dirname(fileURLToPath(import.meta.url)), '..');

export function solanaRoot() {
  return solanaDir;
}

export function clusterConfig(env = process.env) {
  const cluster = env.JAMKKAN_CLUSTER || 'localnet';
  if (cluster === 'devnet') {
    return { cluster, rpc: env.JAMKKAN_RPC || DEVNET_RPC };
  }
  if (cluster !== 'localnet') {
    return { cluster, rpc: env.JAMKKAN_RPC || LOCALNET_RPC, unknown: true };
  }
  return { cluster: 'localnet', rpc: env.JAMKKAN_RPC || LOCALNET_RPC };
}

export function explorerTxUrl(signature, cluster, rpc) {
  if (cluster === 'localnet') {
    const customUrl = encodeURIComponent(rpc || LOCALNET_RPC);
    return `https://explorer.solana.com/tx/${signature}?cluster=custom&customUrl=${customUrl}`;
  }
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

export function localnetStatePath() {
  return join(solanaDir, '.localnet.json');
}

export function loadLocalnetFile() {
  const file = localnetStatePath();
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function assertLocalRpc(rpc) {
  let host = '';
  try {
    host = new URL(rpc).hostname;
  } catch {
    host = '';
  }
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error('로컬 테스트넷은 이 기기 주소만 허용합니다');
  }
}

export function connectionFor(rpc, timeoutMs = 8000) {
  return new Connection(rpc, {
    commitment: 'confirmed',
    fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) }),
  });
}

export function keyPath(rel) {
  return join(solanaDir, rel);
}
