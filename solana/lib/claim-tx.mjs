import { PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { claimIx, claimPda, epochPda } from './program.mjs';

function as32(value) {
  const buf = Buffer.isBuffer(value) ? Buffer.from(value) : Buffer.from(String(value), 'hex');
  if (buf.length !== 32) throw new Error('32바이트가 아닙니다');
  return buf;
}

export function claimAccountList(wallet, epoch, anonHash) {
  const claimer = new PublicKey(wallet);
  const hash = as32(anonHash);
  const [epochRecord] = epochPda(epoch);
  const [claimRecord] = claimPda(epoch, hash);
  return [
    { name: 'claimer', pubkey: claimer.toBase58(), isSigner: true, isWritable: true },
    { name: 'epochRecord', pubkey: epochRecord.toBase58(), isSigner: false, isWritable: false },
    { name: 'claimRecord', pubkey: claimRecord.toBase58(), isSigner: false, isWritable: true },
    { name: 'systemProgram', pubkey: SystemProgram.programId.toBase58(), isSigner: false, isWritable: false },
  ];
}

// 서명하지 않는다. 수수료 지불자는 사용자 지갑.
export function buildUnsignedClaimTx({ wallet, epoch, anonHash, amount, proof, recentBlockhash }) {
  const claimer = new PublicKey(wallet);
  const hash = as32(anonHash);
  const siblings = (proof || []).map((row) => as32(row));
  const tx = new Transaction({
    feePayer: claimer,
    recentBlockhash,
  }).add(claimIx(claimer, Number(epoch), hash, Number(amount), siblings));
  const raw = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  return {
    tx: raw.toString('base64'),
    recentBlockhash,
    feePayer: claimer.toBase58(),
    accounts: claimAccountList(claimer, epoch, hash),
  };
}
