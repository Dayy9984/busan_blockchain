import { PublicKey, Transaction } from '@solana/web3.js';

const UPGRADEABLE_LOADER = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');

export function errorText(err) {
  const logs = Array.isArray(err?.logs) ? err.logs : [];
  return [err?.message || String(err), ...logs].join('\n');
}

export async function sendIx(connection, feePayer, ixs, extraSigners = []) {
  const latest = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: feePayer.publicKey,
    recentBlockhash: latest.blockhash,
  }).add(...ixs);
  tx.sign(feePayer, ...extraSigners);
  const signature = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  const result = await connection.confirmTransaction({
    signature,
    blockhash: latest.blockhash,
    lastValidBlockHeight: latest.lastValidBlockHeight,
  }, 'confirmed');
  if (result.value.err) {
    throw new Error(`거래가 거절됐습니다 ${signature} ${JSON.stringify(result.value.err)}`);
  }
  return signature;
}

export async function expectFail(fn, needle) {
  try {
    await fn();
  } catch (err) {
    const text = errorText(err);
    if (!text.includes(needle)) {
      throw new Error(`실패 이유가 기대와 다릅니다 (${needle})\n${text}`);
    }
    return text;
  }
  throw new Error(`실패해야 하는 명령이 성공했습니다 (${needle})`);
}

// 업그레이드 로더는 배포된 슬롯과 같은 슬롯의 호출을 "Program is not deployed"로 거절한다.
export async function waitUntilInvocable(connection, programId) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const info = await connection.getAccountInfo(programId, 'confirmed');
    if (!info?.executable) {
      await new Promise((r) => setTimeout(r, 400));
      continue;
    }
    if (!info.owner.equals(UPGRADEABLE_LOADER) || info.data.length < 36) return;
    const programData = new PublicKey(info.data.subarray(4, 36));
    const data = await connection.getAccountInfo(programData, 'confirmed');
    if (data && data.data.length >= 12 && data.data.readUInt32LE(0) === 3) {
      const deployedSlot = data.data.readBigUInt64LE(4);
      const slot = BigInt(await connection.getSlot('confirmed'));
      if (slot > deployedSlot) return;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('프로그램이 호출 가능한 다음 슬롯까지 오지 않았습니다');
}

export async function readAccount(connection, pubkey) {
  for (let i = 0; i < 15; i += 1) {
    const info = await connection.getAccountInfo(pubkey, 'confirmed');
    if (info) return info;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`계정을 읽지 못했습니다 ${pubkey.toBase58()}`);
}

export async function fetchTx(connection, signature) {
  for (let i = 0; i < 20; i += 1) {
    const tx = await connection.getTransaction(signature, {
      commitment: 'confirmed',
      maxSupportedTransactionVersion: 0,
    });
    if (tx) return tx;
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`거래를 다시 조회하지 못했습니다 ${signature}`);
}
