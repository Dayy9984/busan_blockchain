import { LAMPORTS_PER_SOL } from '@solana/web3.js';

export async function ensureSol(connection, pubkey, sol) {
  const need = Math.round(sol * LAMPORTS_PER_SOL);
  const have = await connection.getBalance(pubkey, 'confirmed');
  if (have >= need) return null;
  const signature = await connection.requestAirdrop(pubkey, need);
  const latest = await connection.getLatestBlockhash('confirmed');
  await connection.confirmTransaction({
    signature,
    blockhash: latest.blockhash,
    lastValidBlockHeight: latest.lastValidBlockHeight,
  }, 'confirmed');
  return signature;
}
