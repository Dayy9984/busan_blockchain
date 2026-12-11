import { PROGRAM_ID } from '../../solana/lib/program.mjs';
import { clusterConfig, connectionFor, explorerTxUrl, keyPath, loadLocalnetFile } from '../../solana/lib/cluster.mjs';
import { readChainState } from '../../solana/lib/chain-read.mjs';
import { buildUnsignedClaimTx, coSignAndSendClaim } from '../../solana/lib/claim-tx.mjs';
import { loadOrCreateKeypair } from '../../solana/settle.mjs';

function loadSettler() {
  const state = loadLocalnetFile();
  const rel = state?.keys?.settler || '.keys/settler.json';
  return loadOrCreateKeypair(keyPath(rel));
}

export function defaultChain(env = process.env) {
  const cfg = clusterConfig(env);
  const programId = PROGRAM_ID.toBase58();
  let settler = null;
  function payer() {
    if (!settler) settler = loadSettler();
    return settler;
  }
  return {
    config: { cluster: cfg.cluster, rpc: cfg.rpc, programId, unknown: Boolean(cfg.unknown) },
    settlerPublicKey() {
      return payer().publicKey.toBase58();
    },
    async blockhash() {
      const connection = connectionFor(cfg.rpc);
      return connection.getLatestBlockhash('confirmed');
    },
    async read() {
      if (cfg.unknown) {
        throw Object.assign(new Error('지원하지 않는 클러스터입니다'), { status: 400 });
      }
      const connection = connectionFor(cfg.rpc);
      const state = await readChainState(connection);
      return { ok: true, cluster: cfg.cluster, rpc: cfg.rpc, programId, ...state };
    },
    buildClaimTx(args) {
      return buildUnsignedClaimTx({ ...args, feePayer: args.feePayer || payer().publicKey });
    },
    async submitClaim(txBase64) {
      if (cfg.unknown) {
        throw Object.assign(new Error('지원하지 않는 클러스터입니다'), { status: 400 });
      }
      const connection = connectionFor(cfg.rpc);
      const signature = await coSignAndSendClaim(connection, txBase64, payer());
      const cluster = cfg.cluster === 'devnet' ? 'devnet' : 'localnet';
      return {
        ok: true,
        signature,
        explorer: explorerTxUrl(signature, cluster, cfg.rpc),
      };
    },
  };
}
