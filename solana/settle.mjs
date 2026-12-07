import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';

export const DEVNET_RPC = 'https://api.devnet.solana.com';
export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
export const defaultKeypairPath = fileURLToPath(new URL('./.keys/settler.json', import.meta.url));

export function buildMemo({ epoch, root, user, provider, ops }) {
  return `jamkkan:v1:epoch=${epoch}:root=${root}:u=${user}:p=${provider}:o=${ops}`;
}

export function explorerUrl(signature) {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

export function fakeBlockhash() {
  return Keypair.generate().publicKey.toBase58();
}

export function loadOrCreateKeypair(file) {
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file)) {
    const secret = Uint8Array.from(JSON.parse(readFileSync(file, 'utf8')));
    return Keypair.fromSecretKey(secret);
  }
  const kp = Keypair.generate();
  writeFileSync(file, JSON.stringify(Array.from(kp.secretKey)));
  chmodSync(file, 0o600);
  return kp;
}

function assertDevnet(rpc) {
  let host = '';
  try {
    host = new URL(rpc).hostname;
  } catch {
    host = '';
  }
  if (host !== 'api.devnet.solana.com' && host !== 'devnet.solana.com') {
    throw new Error('devnet이 아닌 주소는 거부했습니다');
  }
}

function held(memo, status, extra) {
  return {
    status,
    signature: null,
    explorer: null,
    memo,
    ...extra,
  };
}

async function sendMemo(connection, payer, memo) {
  const latest = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: payer.publicKey,
    recentBlockhash: latest.blockhash,
  }).add(new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: true }],
    data: Buffer.from(memo, 'utf8'),
  }));
  tx.sign(payer);
  const signature = await connection.sendRawTransaction(tx.serialize());
  await connection.confirmTransaction({
    signature,
    blockhash: latest.blockhash,
    lastValidBlockHeight: latest.lastValidBlockHeight,
  }, 'confirmed');
  return signature;
}

export async function recordSettlement(input) {
  const memo = buildMemo(input);
  if (input.dryRun) {
    return held(memo, 'dry_run', { message: '드라이런: 체인에 기록하지 않았습니다.' });
  }

  const rpc = input.rpc || DEVNET_RPC;
  try {
    if (!input.connection) assertDevnet(rpc);
  } catch (err) {
    return held(memo, '기록 보류', { message: err.message });
  }

  let payer;
  try {
    payer = input.keypair || loadOrCreateKeypair(input.keypairPath || defaultKeypairPath);
  } catch (err) {
    return held(memo, '기록 보류', { message: `정산 키를 읽지 못했습니다. ${err.message}` });
  }
  const pubkey = payer.publicKey.toBase58();
  const connection = input.connection || new Connection(rpc, {
    commitment: 'confirmed',
    fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(20000) }),
  });

  try {
    let balance = await connection.getBalance(payer.publicKey);
    if (balance < 10000) {
      try {
        const airdropSig = await connection.requestAirdrop(payer.publicKey, 1_000_000_000);
        const latest = await connection.getLatestBlockhash('confirmed');
        await connection.confirmTransaction({
          signature: airdropSig,
          blockhash: latest.blockhash,
          lastValidBlockHeight: latest.lastValidBlockHeight,
        }, 'confirmed');
        balance = await connection.getBalance(payer.publicKey);
      } catch (err) {
        return held(memo, '기록 보류', {
          pubkey,
          message: `devnet 에어드롭에 실패했습니다. 정산 키 ${pubkey}에 devnet SOL을 넣은 뒤 POST /settle 을 다시 호출하세요. ${err.message}`,
        });
      }
    }
    if (balance < 5000) {
      return held(memo, '기록 보류', {
        pubkey,
        message: `잔액이 부족합니다. 정산 키 ${pubkey}에 devnet SOL을 넣은 뒤 POST /settle 을 다시 호출하세요.`,
      });
    }
    const signature = await sendMemo(connection, payer, memo);
    return {
      status: '기록됨',
      signature,
      explorer: explorerUrl(signature),
      memo,
      pubkey,
      message: 'devnet 메모 거래에 정산 루트를 기록했습니다.',
    };
  } catch (err) {
    return held(memo, '기록 보류', {
      pubkey,
      message: `체인 기록에 실패했습니다. 정산 키 ${pubkey}를 확인하고 POST /settle 을 다시 호출하세요. ${err.message}`,
    });
  }
}

function isDirectRun() {
  const arg = process.argv[1];
  return Boolean(arg) && import.meta.url === pathToFileURL(arg).href;
}

if (isDirectRun()) {
  const dryRun = process.argv.includes('--dry-run');
  const result = await recordSettlement({
    epoch: 0,
    root: '00',
    user: 0,
    provider: 0,
    ops: 0,
    dryRun,
  });
  console.log(JSON.stringify(result, null, 2));
}
