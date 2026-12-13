import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import { anonHash, buildMerkle, toHex } from '../../server/src/merkle.mjs';
import { buildMemo, MEMO_PROGRAM_ID } from '../settle.mjs';
import {
  PROGRAM_ID,
  campaignPda,
  claimPda,
  claimIx,
  createCampaignIx,
  distributeIx,
  decodeCampaign,
  decodeClaim,
  decodeEpoch,
  decodeParams,
  decodeRegistry,
  epochPda,
  executeIx,
  initFounderIx,
  initializeIx,
  paramsPda,
  postEpochIx,
  proposeIx,
  registryPda,
  voteIx,
} from '../lib/program.mjs';
import { errorText, expectFail, fetchTx, readAccount, sendIx, waitUntilInvocable } from '../lib/tx.mjs';
import { memoFromTransaction, parseMemo } from '../lib/verify-core.mjs';

const solanaDir = fileURLToPath(new URL('..', import.meta.url));
const repo = fileURLToPath(new URL('../..', import.meta.url));
const solanaBinDir = join(process.env.HOME, '.local/share/solana/install/active_release/bin');
const host = process.env.JAMKKAN_RPC_HOST || '127.0.0.1';
const port = String(process.env.JAMKKAN_RPC_PORT || '8899');
const rpc = `http://${host}:${port}`;
const ledgerDir = '/tmp/jamkkan-ledger';
const resultPath = join(solanaDir, 'E2E_RESULT.md');

function bin(name) {
  return join(solanaBinDir, name);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function stopValidator(child) {
  if (!child || child.exitCode !== null) return;
  try { process.kill(-child.pid, 'SIGTERM'); } catch { /* 이미 종료 */ }
  try { child.kill('SIGTERM'); } catch { /* 이미 종료 */ }
}

async function waitForRpc(child, log) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`검증기가 바로 종료됐습니다 (코드 ${child.exitCode}).\n${log()}`);
    }
    try {
      const res = await fetch(rpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' }),
        signal: AbortSignal.timeout(2000),
      });
      const body = await res.json();
      if (body.result === 'ok') return;
    } catch { /* 아직 안 뜸 */ }
    await sleep(500);
  }
  throw new Error(`검증기가 ${rpc} 에서 준비되지 않았습니다.\n${log()}`);
}

function runCli(args) {
  const result = spawnSync(bin('solana'), args, {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${solanaBinDir}:${process.env.PATH}` },
  });
  if (result.status !== 0) {
    throw new Error(`solana ${args[0]} 실패\n${result.stdout}\n${result.stderr}`);
  }
  return (result.stdout || '').trim();
}

async function fund(connection, from, to, sol) {
  const tx = new Transaction().add(SystemProgram.transfer({
    fromPubkey: from.publicKey,
    toPubkey: to.publicKey,
    lamports: sol * LAMPORTS_PER_SOL,
  }));
  const latest = await connection.getLatestBlockhash('confirmed');
  tx.feePayer = from.publicKey;
  tx.recentBlockhash = latest.blockhash;
  tx.sign(from);
  const signature = await connection.sendRawTransaction(tx.serialize());
  await connection.confirmTransaction({
    signature,
    blockhash: latest.blockhash,
    lastValidBlockHeight: latest.lastValidBlockHeight,
  }, 'confirmed');
}

function assertEq(name, actual, expected) {
  const a = typeof actual === 'bigint' ? actual.toString() : Buffer.isBuffer(actual) ? actual.toString('hex') : String(actual);
  const e = typeof expected === 'bigint' ? expected.toString() : Buffer.isBuffer(expected) ? expected.toString('hex') : String(expected);
  if (a !== e) throw new Error(`${name} 불일치. 실제 ${a} 기대 ${e}`);
}

async function main() {
  rmSync(resultPath, { force: true });
  const payer = Keypair.generate();
  const settler = Keypair.generate();
  const claimer = Keypair.generate();
  const founders = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
  const keyDir = mkdtempSync(join(tmpdir(), 'jamkkan-e2e-'));
  const keyFile = join(keyDir, 'payer.json');
  writeFileSync(keyFile, JSON.stringify(Array.from(payer.secretKey)));
  chmodSync(keyFile, 0o600);

  let log = '';
  const validator = spawn(bin('solana-test-validator'), [
    '--reset',
    '--quiet',
    '--bind-address', host,
    '--rpc-port', port,
    '--faucet-port', '19099',
    '--gossip-port', '19098',
    '--dynamic-port-range', '19100-19200',
    '--ledger', ledgerDir,
  ], {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  validator.stdout.on('data', (d) => { log += d; });
  validator.stderr.on('data', (d) => { log += d; });
  const stop = () => stopValidator(validator);
  process.on('exit', stop);
  process.on('SIGINT', () => { stop(); process.exit(130); });

  const sigs = {};
  try {
    await waitForRpc(validator, () => log);
    const connection = new Connection(rpc, 'confirmed');
    const dropSig = await connection.requestAirdrop(payer.publicKey, 30 * LAMPORTS_PER_SOL);
    const latest = await connection.getLatestBlockhash('confirmed');
    await connection.confirmTransaction({
      signature: dropSig,
      blockhash: latest.blockhash,
      lastValidBlockHeight: latest.lastValidBlockHeight,
    }, 'confirmed');
    for (const kp of [settler, ...founders]) await fund(connection, payer, kp, 2);

    const deployedText = runCli([
      'program', 'deploy',
      join(solanaDir, 'target/deploy/jamkkan.so'),
      '--program-id', join(solanaDir, 'target/deploy/jamkkan-keypair.json'),
      '--url', rpc,
      '--keypair', keyFile,
      '--commitment', 'confirmed',
    ]);
    if (!deployedText.includes(PROGRAM_ID.toBase58())) {
      throw new Error('배포 출력에 프로그램 아이디가 없습니다');
    }
    await waitUntilInvocable(connection, PROGRAM_ID);

    sigs.initialize = await sendIx(connection, payer, [
      initializeIx(payer.publicKey, settler.publicKey),
    ]);
    for (let g = 0; g < 3; g += 1) {
      sigs[`init_founder_${g}`] = await sendIx(connection, payer, [
        initFounderIx(payer.publicKey, g, founders[g].publicKey),
      ]);
    }

    const campaignId = 7;
    const budget = 1_000_000;
    const cpm = 12_000;
    const bond = 500_000;
    sigs.create_campaign = await sendIx(connection, payer, [
      createCampaignIx(payer.publicKey, campaignId, budget, cpm, bond),
    ]);

    const epoch = 1;
    const balances = [
      { anonId: 'demo-alice', points: 600 },
      { anonId: 'demo-bob', points: 400 },
      { anonId: 'demo-carol', points: 200 },
    ];
    const tree = buildMerkle(epoch, balances);
    const userTotal = 1200;
    const providerTotal = 400;
    const opsTotal = 400;
    const rootHex = toHex(tree.root);
    sigs.post_epoch = await sendIx(connection, settler, [
      postEpochIx(settler.publicKey, epoch, tree.root, userTotal, providerTotal, opsTotal),
    ]);

    const claimAt = tree.proofs.findIndex((p) => p.length > 0);
    if (claimAt < 0) throw new Error('증명이 비어 있습니다. 잎을 더 넣어야 합니다');
    const good = tree.leaves[claimAt];
    const goodHash = anonHash(good.anonId);
    const claimerBefore = await connection.getBalance(claimer.publicKey, 'confirmed');
    const settlerBefore = await connection.getBalance(settler.publicKey, 'confirmed');
    sigs.claim = await sendIx(connection, settler, [
      claimIx(claimer.publicKey, epoch, goodHash, good.points, tree.proofs[claimAt], settler.publicKey),
    ], [claimer]);
    const claimerAfter = await connection.getBalance(claimer.publicKey, 'confirmed');
    const settlerAfter = await connection.getBalance(settler.publicKey, 'confirmed');
    if (claimerBefore !== 0 || claimerAfter !== claimerBefore) {
      throw new Error(`청구자 잔액이 그대로가 아닙니다. 전 ${claimerBefore} 후 ${claimerAfter}`);
    }
    if (settlerAfter >= settlerBefore) {
      throw new Error(`정산 키 잔액이 줄지 않았습니다. 전 ${settlerBefore} 후 ${settlerAfter}`);
    }
    await expectFail(
      () => sendIx(connection, settler, [
        claimIx(claimer.publicKey, epoch, goodHash, good.points, tree.proofs[claimAt], settler.publicKey),
      ], [claimer]),
      'already in use',
    );

    const badLeaf = tree.leaves.find((_, i) => i !== claimAt);
    const badHash = anonHash(badLeaf.anonId);
    const badProof = tree.proofs[tree.leaves.indexOf(badLeaf)].map((sib, i) => {
      const copy = Buffer.from(sib);
      if (i === 0) copy[0] ^= 0xff;
      return copy;
    });
    await expectFail(
      () => sendIx(connection, settler, [
        claimIx(claimer.publicKey, epoch, badHash, badLeaf.points, badProof, settler.publicKey),
      ], [claimer]),
      'merkle proof rejected',
    );

    const opposeId = 1;
    sigs.propose_oppose = await sendIx(connection, founders[0], [
      proposeIx(founders[0].publicKey, opposeId, 7000, 2000, 1000, 100),
    ]);
    sigs.vote_user_no = await sendIx(connection, founders[0], [voteIx(founders[0].publicKey, opposeId, false)]);
    sigs.vote_provider_yes = await sendIx(connection, founders[1], [voteIx(founders[1].publicKey, opposeId, true)]);
    sigs.vote_ops_yes = await sendIx(connection, founders[2], [voteIx(founders[2].publicKey, opposeId, true)]);
    await expectFail(
      () => sendIx(connection, payer, [executeIx(payer.publicKey, opposeId)]),
      'strict majority',
    );

    const [paramsKey] = paramsPda();
    const before = decodeParams((await readAccount(connection, paramsKey)).data);
    assertEq('반대 후 user_bps', before.userBps, 6000);
    assertEq('반대 후 provider_bps', before.providerBps, 2000);
    assertEq('반대 후 ops_bps', before.opsBps, 2000);
    assertEq('반대 후 daily_cap', before.dailyCap, 300);

    const passId = 2;
    sigs.propose_pass = await sendIx(connection, founders[0], [
      proposeIx(founders[0].publicKey, passId, 5000, 3000, 2000, 280),
    ]);
    sigs.vote_pass_0 = await sendIx(connection, founders[0], [voteIx(founders[0].publicKey, passId, true)]);
    sigs.vote_pass_1 = await sendIx(connection, founders[1], [voteIx(founders[1].publicKey, passId, true)]);
    sigs.vote_pass_2 = await sendIx(connection, founders[2], [voteIx(founders[2].publicKey, passId, true)]);
    sigs.execute_pass = await sendIx(connection, payer, [executeIx(payer.publicKey, passId)]);

    const after = decodeParams((await readAccount(connection, paramsKey)).data);
    assertEq('가결 user_bps', after.userBps, 5000);
    assertEq('가결 provider_bps', after.providerBps, 3000);
    assertEq('가결 ops_bps', after.opsBps, 2000);
    assertEq('가결 daily_cap', after.dailyCap, 280);
    assertEq('정산 키', after.settler.toBase58(), settler.publicKey.toBase58());

    const registry = decodeRegistry((await readAccount(connection, registryPda()[0])).data);
    assertEq('그룹 인원', registry.counts.join(','), '1,1,1');

    const [campaignKey] = campaignPda(payer.publicKey, campaignId);
    const campaignInfo = await readAccount(connection, campaignKey);
    const campaign = decodeCampaign(campaignInfo.data);
    assertEq('캠페인 예산', campaign.budget, BigInt(budget));
    assertEq('캠페인 단가', campaign.cpm, BigInt(cpm));
    assertEq('캠페인 보증금', campaign.bond, BigInt(bond));
    if (Number(campaignInfo.lamports) < budget + bond) {
      throw new Error(`예치 람포트가 부족합니다. 계정 ${campaignInfo.lamports} 기대 최소 ${budget + bond}`);
    }

    // 에스크로 집행 — 정산 총액에서 파트너·운영 몫이 에스크로 밖으로 즉시 나간다.
    // 비율은 거버넌스 가결 후 값(5000·3000·2000)을 그대로 읽어서 기대치를 계산한다.
    // 수신 지갑은 rent-exempt 를 채운 기존 계정이어야 한다(새 지갑에 소액 입금은 체인이 거절).
    // 제공자 그룹 창립자와 운영 그룹 창립자 지갑을 그대로 쓴다 — 실서비스에서도 파트너·운영 지갑은 기존 계정.
    const partnerPay = founders[1];
    const opsPay = founders[2];
    const distAmount = 100_000;
    const paramsNow = decodeParams((await readAccount(connection, paramsKey)).data);
    const expectedPartner = Number(BigInt(distAmount) * BigInt(paramsNow.providerBps) / 10_000n);
    const expectedOps = Number(BigInt(distAmount) * BigInt(paramsNow.opsBps) / 10_000n);
    const campBeforeDist = Number((await readAccount(connection, campaignKey)).lamports);
    const partnerBefore = await connection.getBalance(partnerPay.publicKey, 'confirmed');
    const opsBefore = await connection.getBalance(opsPay.publicKey, 'confirmed');
    sigs.distribute = await sendIx(connection, settler, [
      distributeIx(settler.publicKey, payer.publicKey, campaignId, distAmount, partnerPay.publicKey, opsPay.publicKey),
    ]);
    assertEq('파트너 즉시 지급', await connection.getBalance(partnerPay.publicKey, 'confirmed'), partnerBefore + expectedPartner);
    assertEq('운영 즉시 지급', await connection.getBalance(opsPay.publicKey, 'confirmed'), opsBefore + expectedOps);
    const campAfterDist = Number((await readAccount(connection, campaignKey)).lamports);
    assertEq('에스크로 차감액', campBeforeDist - campAfterDist, expectedPartner + expectedOps);
    // 사용자 몫은 에스크로에 남는다 — 국내는 포인트 지급이라 온체인 지급 없음, 해외는 USDC 청구 재원.
    await expectFail(
      () => sendIx(connection, payer, [
        distributeIx(payer.publicKey, payer.publicKey, campaignId, distAmount, partnerPay.publicKey, opsPay.publicKey),
      ]),
      'not the settler',
    );
    await expectFail(
      () => sendIx(connection, settler, [
        distributeIx(settler.publicKey, payer.publicKey, campaignId, 999_999_999_999, partnerPay.publicKey, opsPay.publicKey),
      ]),
      'escrow balance too low',
    );

    const epochInfo = decodeEpoch((await readAccount(connection, epochPda(epoch)[0])).data);
    if (!epochInfo.merkleRoot.equals(Buffer.from(tree.root))) throw new Error('구간에 기록된 루트가 서버 계산값과 다릅니다');
    assertEq('사용자 합계', epochInfo.userTotal, BigInt(userTotal));
    assertEq('제공자 합계', epochInfo.providerTotal, BigInt(providerTotal));
    assertEq('운영 합계', epochInfo.opsTotal, BigInt(opsTotal));

    const claimInfo = decodeClaim((await readAccount(connection, claimPda(epoch, goodHash)[0])).data);
    assertEq('청구 금액', claimInfo.amount, BigInt(good.points));
    assertEq('청구자', claimInfo.claimer.toBase58(), claimer.publicKey.toBase58());
    if (!claimInfo.anonHash.equals(Buffer.from(goodHash))) throw new Error('청구 해시가 다릅니다');

    const memo = buildMemo({
      epoch,
      root: rootHex,
      user: userTotal,
      provider: providerTotal,
      ops: opsTotal,
    });
    sigs.memo = await sendIx(connection, settler, [
      new TransactionInstruction({
        programId: MEMO_PROGRAM_ID,
        keys: [{ pubkey: settler.publicKey, isSigner: true, isWritable: true }],
        data: Buffer.from(memo, 'utf8'),
      }),
    ]);
    const memoTx = await fetchTx(connection, sigs.memo);
    const memoText = memoFromTransaction(memoTx);
    const parsed = parseMemo(memoText || '');
    if (!parsed || parsed.root !== rootHex) {
      throw new Error(`메모 루트가 서버 계산값과 다릅니다. 메모 ${memoText} 기대 루트 ${rootHex}`);
    }

    const ledgerFile = join(keyDir, 'ledger.json');
    const events = balances.map((b, i) => ({
      anonId: b.anonId,
      epoch,
      settled: true,
      userJeon: b.points,
      providerJeon: i === 0 ? providerTotal : 0,
      opsJeon: i === 0 ? opsTotal : 0,
    }));
    writeFileSync(ledgerFile, JSON.stringify({ nonces: [], events, daily: {}, epochs: [] }));
    const checked = spawnSync(process.execPath, [join(solanaDir, 'verify.mjs'), sigs.memo], {
      encoding: 'utf8',
      env: { ...process.env, JAMKKAN_DATA: ledgerFile, SOLANA_RPC: rpc },
    });
    if (checked.status !== 0 || !checked.stdout.includes('검증 일치')) {
      throw new Error(`verify.mjs 가 일치를 내지 않았습니다.\n${checked.stdout}\n${checked.stderr}`);
    }

    const lines = [
      '# 로컬 검증 결과',
      '',
      '상태: 통과',
      `시각: ${new Date().toISOString()}`,
      `프로그램: ${PROGRAM_ID.toBase58()}`,
      `RPC: ${rpc}`,
      '검증기: 확인 후 종료함',
      '',
      '## 계정 대조',
      `- 캠페인 예치: 예산 ${budget} + 보증금 ${bond} 람포트. 계정 람포트 ${campaignInfo.lamports}`,
      `- 구간 ${epoch} 루트: ${rootHex}`,
      `- 합계: 사용자 ${userTotal} / 제공자 ${providerTotal} / 운영 ${opsTotal}`,
      `- 청구자: ${claimer.publicKey.toBase58()} (잔액 0, 수수료·임대료는 정산 키)`,
      '- 같은 구간·해시 재청구: 거부됨 (already in use)',
      '- 잘못된 증명: 거부됨 (merkle proof rejected)',
      '- 한 그룹 반대 실행: 거부됨. Params 는 6000/2000/2000, 하루 상한 300 유지',
      '- 세 그룹 과반 실행: Params 5000/3000/2000, 하루 상한 280',
      `- 메모 재조회 루트: ${parsed.root} (서버 계산값과 같음)`,
      '- verify.mjs: 검증 일치',
      '',
      '## 서명',
      ...Object.entries(sigs).map(([name, sig]) => `- ${name}: ${sig}`),
      '',
    ];
    writeFileSync(resultPath, lines.join('\n'));
    console.log(`통과. 결과 ${resultPath}`);
    console.log(`메모 서명 ${sigs.memo}`);
  } catch (err) {
    console.error(errorText(err));
    process.exitCode = 1;
  } finally {
    stop();
    await sleep(300);
    if (validator.exitCode === null) {
      try { process.kill(-validator.pid, 'SIGKILL'); } catch { /* 종료됨 */ }
    }
    rmSync(keyDir, { recursive: true, force: true });
    validator.stdout?.destroy();
    validator.stderr?.destroy();
    validator.unref();
  }
}

await main();
process.exit(process.exitCode || 0);
