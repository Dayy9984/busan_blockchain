import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { Connection, TransactionInstruction } from '@solana/web3.js';
import {
  DEVNET_RPC,
  MEMO_PROGRAM_ID,
  buildMemo,
  defaultKeypairPath,
  explorerUrl,
  loadOrCreateKeypair,
} from '../settle.mjs';
import {
  ACCOUNT_SPACE,
  PROGRAM_ID,
  decodeEpoch,
  decodeParams,
  epochPda,
  initializeIx,
  paramsPda,
  postEpochIx,
} from '../lib/program.mjs';
import { formatSol, requiredLamports } from '../lib/rent.mjs';
import { fetchTx, readAccount, sendIx, waitUntilInvocable } from '../lib/tx.mjs';
import {
  assertAllowedRpc,
  latestEpoch,
  loadLedger,
  memoFromTransaction,
  parseMemo,
} from '../lib/verify-core.mjs';

const solanaDir = fileURLToPath(new URL('..', import.meta.url));
const repo = fileURLToPath(new URL('../..', import.meta.url));
const solanaBinDir = join(process.env.HOME, '.local/share/solana/install/active_release/bin');

function ledgerFile() {
  return process.env.JAMKKAN_DATA || join(repo, 'server', 'data', 'ledger.json');
}

function connection() {
  assertAllowedRpc(DEVNET_RPC);
  return new Connection(DEVNET_RPC, {
    commitment: 'confirmed',
    fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(20000) }),
  });
}

async function rentOf(conn, bytes) {
  return conn.getMinimumBalanceForRentExemption(bytes);
}

export async function quoteDeploy(conn, { deployed, paramsExist, epochExist, programBytes }) {
  const fees = deployed ? 20_000 : (Math.ceil(programBytes / 900) + 8) * 10_000 + 50_000_000;
  const parts = {
    buffer: deployed ? 0 : await rentOf(conn, ACCOUNT_SPACE.bufferHeader + programBytes),
    programData: deployed ? 0 : await rentOf(conn, ACCOUNT_SPACE.programDataHeader + programBytes),
    programAccount: deployed ? 0 : await rentOf(conn, ACCOUNT_SPACE.program),
    params: paramsExist ? 0 : await rentOf(conn, ACCOUNT_SPACE.params),
    registry: paramsExist ? 0 : await rentOf(conn, ACCOUNT_SPACE.registry),
    epoch: epochExist ? 0 : await rentOf(conn, ACCOUNT_SPACE.epoch),
    fees,
  };
  return { parts, total: requiredLamports(parts) };
}

function deployProgram(keypairFile) {
  const result = spawnSync(join(solanaBinDir, 'solana'), [
    'program', 'deploy',
    join(solanaDir, 'target/deploy/jamkkan.so'),
    '--program-id', join(solanaDir, 'target/deploy/jamkkan-keypair.json'),
    '--url', DEVNET_RPC,
    '--keypair', keypairFile,
    '--commitment', 'confirmed',
  ], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${solanaBinDir}:${process.env.PATH}` },
  });
  if (result.status !== 0) {
    throw new Error(`프로그램 배포에 실패했습니다.\n${result.stdout}\n${result.stderr}`);
  }
}

function printShort(pubkey, balance, total, parts) {
  console.log('정산 키에 SOL이 부족합니다.');
  console.log(`주소: ${pubkey}`);
  console.log(`키 파일: ${defaultKeypairPath}`);
  console.log(`현재 잔액: ${formatSol(balance)}`);
  console.log(`필요한 금액: ${formatSol(total)}`);
  console.log('내역:');
  console.log(`- 프로그램 버퍼 임대: ${formatSol(parts.buffer)}`);
  console.log(`- 프로그램 데이터 임대: ${formatSol(parts.programData)}`);
  console.log(`- 프로그램 계정 임대: ${formatSol(parts.programAccount)}`);
  console.log(`- 초기화 계정 임대: ${formatSol(parts.params + parts.registry)}`);
  console.log(`- 구간 계정 임대: ${formatSol(parts.epoch)}`);
  console.log(`- 수수료 여유: ${formatSol(parts.fees)}`);
  console.log('이 주소로 devnet SOL을 보낸 뒤 다시 실행하세요. 에어드롭은 하지 않습니다.');
}

async function main() {
  const file = ledgerFile();
  const state = loadLedger(file);
  const epochRec = latestEpoch(state);
  const soPath = join(solanaDir, 'target/deploy/jamkkan.so');
  const programBytes = statSync(soPath).size;
  const payer = loadOrCreateKeypair(defaultKeypairPath);
  const conn = connection();
  const balance = await conn.getBalance(payer.publicKey, 'confirmed');
  const programInfo = await conn.getAccountInfo(PROGRAM_ID, 'confirmed');
  const deployed = Boolean(programInfo?.executable);
  const [paramsKey] = paramsPda();
  const paramsInfo = await conn.getAccountInfo(paramsKey, 'confirmed');
  const epochKey = epochRec ? epochPda(epochRec.epoch)[0] : null;
  const epochInfo = epochKey ? await conn.getAccountInfo(epochKey, 'confirmed') : null;
  const quote = await quoteDeploy(conn, {
    deployed,
    paramsExist: Boolean(paramsInfo),
    epochExist: Boolean(epochInfo),
    programBytes,
  });
  if (balance < quote.total) {
    printShort(payer.publicKey.toBase58(), balance, quote.total, quote.parts);
    process.exit(2);
  }
  if (!epochRec) {
    console.log('서버 장부에 정산 구간이 없습니다.');
    console.log(`장부: ${file}`);
    console.log('서버에서 POST /settle 로 구간을 만든 뒤 다시 실행하세요.');
    process.exit(1);
  }
  const rootHex = String(epochRec.root || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(rootHex)) throw new Error('장부 루트가 64자리 16진수가 아닙니다');
  const user = Number(epochRec.totals?.userJeon);
  const provider = Number(epochRec.totals?.providerJeon);
  const ops = Number(epochRec.totals?.opsJeon);
  if (![user, provider, ops].every((n) => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error('장부 합계(userJeon, providerJeon, opsJeon)가 없습니다');
  }

  if (!deployed) {
    const dir = mkdtempSync(join(tmpdir(), 'jamkkan-devnet-'));
    const keyFile = join(dir, 'settler.json');
    try {
      writeFileSync(keyFile, JSON.stringify(Array.from(payer.secretKey)));
      chmodSync(keyFile, 0o600);
      deployProgram(keyFile);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    await waitUntilInvocable(conn, PROGRAM_ID);
    console.log(`배포됨: ${PROGRAM_ID.toBase58()}`);
  } else {
    console.log(`이미 배포됨: ${PROGRAM_ID.toBase58()}`);
  }

  if (!paramsInfo) {
    const sig = await sendIx(conn, payer, [initializeIx(payer.publicKey, payer.publicKey)]);
    console.log(`initialize: ${explorerUrl(sig)}`);
  }
  const params = decodeParams((await readAccount(conn, paramsKey)).data);
  if (!params.settler.equals(payer.publicKey)) {
    throw new Error(`체인 정산 키가 이 키와 다릅니다. 체인 ${params.settler.toBase58()} 로컬 ${payer.publicKey.toBase58()}`);
  }

  let postSig = null;
  if (!epochInfo) {
    postSig = await sendIx(conn, payer, [
      postEpochIx(payer.publicKey, Number(epochRec.epoch), Buffer.from(rootHex, 'hex'), user, provider, ops),
    ]);
    console.log(`post_epoch: ${explorerUrl(postSig)}`);
  } else {
    console.log('구간 계정이 이미 있어 post_epoch 는 건너뜁니다.');
  }

  const onchain = decodeEpoch((await readAccount(conn, epochKey)).data);
  const onRoot = Buffer.from(onchain.merkleRoot).toString('hex');
  if (onRoot !== rootHex || onchain.userTotal !== BigInt(user) || onchain.providerTotal !== BigInt(provider) || onchain.opsTotal !== BigInt(ops)) {
    throw new Error(`체인 구간이 장부와 다릅니다. 체인 루트 ${onRoot} 장부 루트 ${rootHex}`);
  }

  const memo = buildMemo({ epoch: epochRec.epoch, root: rootHex, user, provider, ops });
  const memoSig = await sendIx(conn, payer, [
    new TransactionInstruction({
      programId: MEMO_PROGRAM_ID,
      keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: true }],
      data: Buffer.from(memo, 'utf8'),
    }),
  ]);
  const memoTx = await fetchTx(conn, memoSig);
  const parsed = parseMemo(memoFromTransaction(memoTx) || '');
  if (!parsed || parsed.root !== rootHex || parsed.u !== user || parsed.p !== provider || parsed.o !== ops) {
    throw new Error('메모를 다시 읽었을 때 장부 값과 다릅니다');
  }

  console.log('체인에서 다시 읽은 루트·합계가 장부와 같습니다.');
  console.log(`프로그램: https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`);
  console.log(`구간 계정: https://explorer.solana.com/address/${epochKey.toBase58()}?cluster=devnet`);
  if (postSig) console.log(`구간 거래: ${explorerUrl(postSig)}`);
  console.log(`메모 거래: ${explorerUrl(memoSig)}`);
  console.log(`검증: node verify.mjs ${memoSig}`);
}

function isDirectRun() {
  const arg = process.argv[1];
  return Boolean(arg) && import.meta.url === pathToFileURL(arg).href;
}

if (isDirectRun()) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
