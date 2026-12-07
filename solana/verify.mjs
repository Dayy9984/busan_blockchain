import { Connection } from '@solana/web3.js';
import { dirname, join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import {
  assertAllowedRpc,
  loadLedger,
  memoFromTransaction,
  parseMemo,
  recomputeFromState,
  verdict,
} from './lib/verify-core.mjs';

const solanaDir = dirname(fileURLToPath(import.meta.url));
const repo = dirname(solanaDir);

export function ledgerPath() {
  return process.env.JAMKKAN_DATA || join(repo, 'server', 'data', 'ledger.json');
}

export function rpcCandidates() {
  if (process.env.SOLANA_RPC) return [process.env.SOLANA_RPC];
  return ['http://127.0.0.1:8899', 'https://api.devnet.solana.com'];
}

export async function findTransaction(signature) {
  const urls = rpcCandidates();
  let last = null;
  for (const url of urls) {
    assertAllowedRpc(url);
    try {
      const connection = new Connection(url, {
        commitment: 'confirmed',
        fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(20000) }),
      });
      const tx = await connection.getTransaction(signature, {
        commitment: 'confirmed',
        maxSupportedTransactionVersion: 0,
      });
      if (tx) return { tx, url };
    } catch (err) {
      last = err;
    }
  }
  const why = last ? ` ${last.message}` : '';
  throw new Error(`devnet과 localnet에서 거래를 찾지 못했습니다.${why}`);
}

export async function checkSignature(signature) {
  const found = await findTransaction(signature);
  const text = memoFromTransaction(found.tx);
  const memo = parseMemo(text || '');
  const state = loadLedger(ledgerPath());
  const computed = memo ? recomputeFromState(state, memo.epoch) : null;
  return {
    ok: verdict(memo, computed),
    memo,
    computed,
    memoText: text,
    url: found.url,
    ledger: ledgerPath(),
  };
}

function printResult(result) {
  console.log(result.ok ? '검증 일치' : '검증 불일치');
  if (result.memoText) console.log(`메모: ${result.memoText}`);
  if (result.memo) {
    console.log(`메모 값 구간 ${result.memo.epoch} 루트 ${result.memo.root} 사용자 ${result.memo.u} 제공자 ${result.memo.p} 운영 ${result.memo.o}`);
  }
  if (result.computed) {
    console.log(`장부 재계산 루트 ${result.computed.root} 사용자 ${result.computed.user} 제공자 ${result.computed.provider} 운영 ${result.computed.ops}`);
  } else {
    console.log('장부에서 이 구간을 다시 계산하지 못했습니다.');
  }
  console.log(`조회: ${result.url}`);
  console.log(`장부: ${result.ledger}`);
}

function isDirectRun() {
  const arg = process.argv[1];
  return Boolean(arg) && import.meta.url === pathToFileURL(arg).href;
}

if (isDirectRun()) {
  const signature = process.argv[2];
  if (!signature || signature.startsWith('-')) {
    console.error('사용법: node verify.mjs <서명>');
    process.exit(1);
  }
  try {
    const result = await checkSignature(signature);
    printResult(result);
    process.exit(result.ok ? 0 : 1);
  } catch (err) {
    console.log('검증 불일치');
    console.error(err.message);
    process.exit(1);
  }
}
