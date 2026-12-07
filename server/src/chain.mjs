import { PROGRAM_ID } from '../../solana/lib/program.mjs';
import { clusterConfig, connectionFor } from '../../solana/lib/cluster.mjs';
import { readChainState } from '../../solana/lib/chain-read.mjs';
import { buildUnsignedClaimTx } from '../../solana/lib/claim-tx.mjs';

export function defaultChain(env = process.env) {
  const cfg = clusterConfig(env);
  const programId = PROGRAM_ID.toBase58();
  return {
    config: { cluster: cfg.cluster, rpc: cfg.rpc, programId, unknown: Boolean(cfg.unknown) },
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
      return buildUnsignedClaimTx(args);
    },
  };
}
