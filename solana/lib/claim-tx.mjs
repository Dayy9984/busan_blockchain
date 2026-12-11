import { PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { PROGRAM_ID, claimIx, claimPda, epochPda, ixDisc } from './program.mjs';
import { errorText } from './tx.mjs';

function as32(value) {
  const buf = Buffer.isBuffer(value) ? Buffer.from(value) : Buffer.from(String(value), 'hex');
  if (buf.length !== 32) throw new Error('32바이트가 아닙니다');
  return buf;
}

function fail(message) {
  return Object.assign(new Error(message), { status: 400 });
}

export function claimAccountList(wallet, epoch, anonHash, payer) {
  const claimer = new PublicKey(wallet);
  const payerKey = payer ? new PublicKey(payer) : claimer;
  const hash = as32(anonHash);
  const [epochRecord] = epochPda(epoch);
  const [claimRecord] = claimPda(epoch, hash);
  return [
    { name: 'claimer', pubkey: claimer.toBase58(), isSigner: true, isWritable: false },
    { name: 'payer', pubkey: payerKey.toBase58(), isSigner: true, isWritable: true },
    { name: 'epochRecord', pubkey: epochRecord.toBase58(), isSigner: false, isWritable: false },
    { name: 'claimRecord', pubkey: claimRecord.toBase58(), isSigner: false, isWritable: true },
    { name: 'systemProgram', pubkey: SystemProgram.programId.toBase58(), isSigner: false, isWritable: false },
  ];
}

// 서명하지 않는다. feePayer 가 없으면 수수료 지불자는 사용자 지갑.
export function buildUnsignedClaimTx({ wallet, epoch, anonHash, amount, proof, recentBlockhash, feePayer }) {
  const claimer = new PublicKey(wallet);
  const payer = feePayer ? new PublicKey(feePayer) : claimer;
  const hash = as32(anonHash);
  const siblings = (proof || []).map((row) => as32(row));
  const tx = new Transaction({
    feePayer: payer,
    recentBlockhash,
  }).add(claimIx(claimer, Number(epoch), hash, Number(amount), siblings, payer));
  const raw = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  return {
    tx: raw.toString('base64'),
    recentBlockhash,
    feePayer: payer.toBase58(),
    accounts: claimAccountList(claimer, epoch, hash, payer),
  };
}

export function assertSponsoredClaim(tx, payer) {
  if (!tx?.feePayer || !tx.feePayer.equals(payer)) throw fail('수수료 지불자가 정산 키가 아닙니다');
  if (tx.instructions.length !== 1) throw fail('청구 거래는 명령이 하나여야 합니다');
  const instruction = tx.instructions[0];
  if (!instruction.programId.equals(PROGRAM_ID)) throw fail('다른 프로그램 거래는 받지 않습니다');
  const disc = Buffer.from(ixDisc('claim'));
  if (instruction.data.length < 8 || !instruction.data.subarray(0, 8).equals(disc)) {
    throw fail('claim 명령이 아닙니다');
  }
  if (instruction.keys.length !== 5) throw fail('청구 계정 수가 다릅니다');
  const [claimer, rentPayer, , claimRecord, system] = instruction.keys;
  if (!claimer.isSigner || claimer.isWritable) throw fail('청구자는 서명만 해야 합니다');
  if (claimer.pubkey.equals(payer)) throw fail('청구자와 정산 키가 같습니다');
  if (!rentPayer.pubkey.equals(payer) || !rentPayer.isSigner || !rentPayer.isWritable) {
    throw fail('정산 키가 임대료 지불자가 아닙니다');
  }
  if (!claimRecord.isWritable || claimRecord.isSigner) throw fail('청구 기록 계정이 올바르지 않습니다');
  if (!system.pubkey.equals(SystemProgram.programId)) throw fail('시스템 프로그램이 아닙니다');
  const userSig = tx.signatures.find((row) => row.publicKey.equals(claimer.pubkey));
  if (!userSig?.signature) throw fail('사용자 서명이 없습니다');
  if (!tx.verifySignatures(false)) throw fail('사용자 서명이 올바르지 않습니다');
}

export function coSignClaimTx(txBase64, settler) {
  let tx;
  try {
    tx = Transaction.from(Buffer.from(txBase64, 'base64'));
  } catch {
    throw fail('청구 거래를 읽지 못했습니다');
  }
  assertSponsoredClaim(tx, settler.publicKey);
  tx.partialSign(settler);
  if (!tx.verifySignatures()) throw fail('서명이 완전하지 않습니다');
  return tx;
}

export async function coSignAndSendClaim(connection, txBase64, settler) {
  const tx = coSignClaimTx(txBase64, settler);
  let signature;
  try {
    signature = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  } catch (err) {
    throw Object.assign(new Error(`청구 거래를 보내지 못했습니다. ${errorText(err)}`), { status: 400 });
  }
  try {
    const result = await connection.confirmTransaction(signature, 'confirmed');
    if (result.value?.err) {
      throw Object.assign(new Error(`청구 거래가 거절됐습니다. ${JSON.stringify(result.value.err)}`), { status: 400 });
    }
  } catch (err) {
    if (err.status) throw err;
    throw Object.assign(new Error(`청구 확인에 실패했습니다. ${errorText(err)}`), { status: 503 });
  }
  return signature;
}
