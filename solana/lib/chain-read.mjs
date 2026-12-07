import { createRequire } from 'node:module';
import { PROGRAM_ID, accountDisc, decodeParams, decodeProposal, paramsPda } from './program.mjs';

const require = createRequire(import.meta.url);
const bs58 = require('bs58');

export async function readChainState(connection) {
  const [paramsKey] = paramsPda();
  const info = await connection.getAccountInfo(paramsKey, 'confirmed');
  if (!info) {
    throw Object.assign(new Error('Params 계정이 없습니다. 로컬 검증기 준비를 먼저 실행하세요.'), { status: 503 });
  }
  const params = decodeParams(info.data);
  const disc = bs58.encode(Buffer.from(accountDisc('Proposal')));
  const found = await connection.getProgramAccounts(PROGRAM_ID, {
    commitment: 'confirmed',
    filters: [
      { dataSize: 72 },
      { memcmp: { offset: 0, bytes: disc } },
    ],
  });
  const proposals = found
    .map((row) => {
      const decoded = decodeProposal(row.account.data);
      return {
        id: decoded.id.toString(),
        address: row.pubkey.toBase58(),
        proposer: decoded.proposer.toBase58(),
        userBps: decoded.userBps,
        providerBps: decoded.providerBps,
        opsBps: decoded.opsBps,
        dailyCap: decoded.dailyCap,
        yes: decoded.yes,
        no: decoded.no,
        executed: decoded.executed,
      };
    })
    .sort((a, b) => {
      const d = BigInt(b.id) - BigInt(a.id);
      if (d > 0n) return 1;
      if (d < 0n) return -1;
      return 0;
    })
    .slice(0, 10);

  return {
    programId: PROGRAM_ID.toBase58(),
    paramsAddress: paramsKey.toBase58(),
    params: {
      userBps: params.userBps,
      providerBps: params.providerBps,
      opsBps: params.opsBps,
      dailyCap: params.dailyCap,
      authority: params.authority.toBase58(),
      settler: params.settler.toBase58(),
      address: paramsKey.toBase58(),
    },
    proposals,
  };
}
