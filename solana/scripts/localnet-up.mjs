import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { openSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadOrCreateKeypair } from '../settle.mjs';
import {
  LOCALNET_RPC,
  connectionFor,
  keyPath,
  loadLocalnetFile,
  localnetStatePath,
  solanaRoot,
} from '../lib/cluster.mjs';
import { ensureSol } from '../lib/fund.mjs';
import {
  PROGRAM_ID,
  campaignPda,
  createCampaignIx,
  decodeParams,
  decodeRegistry,
  initFounderIx,
  initializeIx,
  paramsPda,
  registryPda,
} from '../lib/program.mjs';
import { readAccount, sendIx, waitUntilInvocable } from '../lib/tx.mjs';

const HOST = '127.0.0.1';
const RPC_PORT = '18899';
const FAUCET_PORT = '19900';
const LEDGER = '/tmp/jamkkan-ledger';
const CAMPAIGN_ID = 1;
const BUDGET = 1_000_000;
const CPM = 12_000;
const BOND = 500_000;
const solanaBinDir = join(process.env.HOME, '.local/share/solana/install/active_release/bin');
const root = solanaRoot();

function bin(name) {
  return join(solanaBinDir, name);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function healthy() {
  try {
    const res = await fetch(LOCALNET_RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' }),
      signal: AbortSignal.timeout(2000),
    });
    const body = await res.json();
    return body.result === 'ok';
  } catch {
    return false;
  }
}

function listeners(port) {
  try {
    const out = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' });
    return [...new Set(out.split(/\s+/).filter(Boolean))];
  } catch {
    return [];
  }
}

function startValidator() {
  const logFd = openSync('/tmp/jamkkan-validator.log', 'a');
  const child = spawn(bin('solana-test-validator'), [
    '--reset',
    '--quiet',
    '--bind-address', HOST,
    '--rpc-port', RPC_PORT,
    '--faucet-port', FAUCET_PORT,
    '--gossip-port', '18998',
    '--dynamic-port-range', '19010-19080',
    '--ledger', LEDGER,
  ], {
    detached: true,
    stdio: ['ignore', logFd, logFd],
  });
  child.unref();
  return child.pid;
}

async function waitHealth(pid) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (pid && !alive(pid)) {
      throw new Error('검증기가 바로 종료됐습니다. /tmp/jamkkan-validator.log 를 확인하세요.');
    }
    if (await healthy()) return;
    await sleep(500);
  }
  throw new Error(`검증기가 ${LOCALNET_RPC} 에서 준비되지 않았습니다.`);
}

function deploy(authorityFile) {
  const result = spawnSync(bin('solana'), [
    'program', 'deploy',
    join(root, 'target/deploy/jamkkan.so'),
    '--program-id', join(root, 'target/deploy/jamkkan-keypair.json'),
    '--url', LOCALNET_RPC,
    '--keypair', authorityFile,
    '--commitment', 'confirmed',
  ], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${solanaBinDir}:${process.env.PATH}` },
  });
  if (result.status !== 0) {
    throw new Error(`프로그램 배포 실패\n${result.stdout || ''}\n${result.stderr || ''}`);
  }
  console.log((result.stdout || result.stderr || '프로그램 배포 완료').trim());
}

const GROUP_KEYS = [
  '.keys/founder-user.json',
  '.keys/founder-provider.json',
  '.keys/founder-ops.json',
];

async function main() {
  const authorityFile = keyPath('.keys/localnet-authority.json');
  const authority = loadOrCreateKeypair(authorityFile);
  const settler = loadOrCreateKeypair(keyPath('.keys/settler.json'));
  const founders = GROUP_KEYS.map((rel) => loadOrCreateKeypair(keyPath(rel)));
  const advertiser = loadOrCreateKeypair(keyPath('.keys/advertiser.json'));

  let pid = null;
  if (await healthy()) {
    console.log('검증기가 이미 떠 있습니다. 재사용합니다.');
    const prev = loadLocalnetFile();
    if (prev?.validatorPid && alive(prev.validatorPid)) pid = prev.validatorPid;
  } else {
    const busy = listeners(Number(RPC_PORT));
    if (busy.length) {
      throw new Error(`포트 ${RPC_PORT} 를 다른 프로세스가 사용 중입니다: ${busy.join(', ')}`);
    }
    pid = startValidator();
    console.log(`로컬 검증기를 띄웠습니다. pid ${pid}, 원장 ${LEDGER}`);
    await waitHealth(pid);
  }

  const connection = connectionFor(LOCALNET_RPC);
  const drop = await ensureSol(connection, authority.publicKey, 20);
  if (drop) console.log(`권한 키 에어드롭 ${drop}`);
  deploy(authorityFile);
  await waitUntilInvocable(connection, PROGRAM_ID);

  const [paramsKey] = paramsPda();
  if (!await connection.getAccountInfo(paramsKey, 'confirmed')) {
    const sig = await sendIx(connection, authority, [
      initializeIx(authority.publicKey, settler.publicKey),
    ]);
    console.log(`initialize ${sig}`);
  }

  const params = decodeParams((await readAccount(connection, paramsKey)).data);
  if (!params.settler.equals(settler.publicKey)) {
    throw new Error(
      `체인 정산 키와 서버 키가 다릅니다. 체인 ${params.settler.toBase58()} 파일 ${settler.publicKey.toBase58()}. localnet-down 후 다시 실행하세요.`,
    );
  }

  const [registryKey] = registryPda();
  let registry = decodeRegistry((await readAccount(connection, registryKey)).data);
  if (!params.authority.equals(authority.publicKey) && registry.counts.some((n) => n === 0)) {
    throw new Error('권한 키가 달라 비어 있는 창립 멤버를 만들 수 없습니다. localnet-down 후 다시 실행하세요.');
  }
  for (let g = 0; g < 3; g += 1) {
    if (registry.counts[g] === 0) {
      const sig = await sendIx(connection, authority, [
        initFounderIx(authority.publicKey, g, founders[g].publicKey),
      ]);
      console.log(`init_founder ${g} ${sig}`);
    } else if (!registry.founders[g].equals(founders[g].publicKey)) {
      throw new Error(`그룹 ${g} 창립 키가 체인과 다릅니다. localnet-down 후 다시 실행하세요.`);
    }
  }

  const [campaignKey] = campaignPda(advertiser.publicKey, CAMPAIGN_ID);
  if (!await connection.getAccountInfo(campaignKey, 'confirmed')) {
    await ensureSol(connection, advertiser.publicKey, 2);
    const sig = await sendIx(connection, advertiser, [
      createCampaignIx(advertiser.publicKey, CAMPAIGN_ID, BUDGET, CPM, BOND),
    ]);
    console.log(`create_campaign ${sig}`);
  }

  for (const founder of founders) {
    const sig = await ensureSol(connection, founder.publicKey, 2);
    if (sig) console.log(`창립 멤버 에어드롭 ${founder.publicKey.toBase58()} ${sig}`);
  }
  const settlerDrop = await ensureSol(connection, settler.publicKey, 2);
  if (settlerDrop) console.log(`정산 키 에어드롭 ${settler.publicKey.toBase58()} ${settlerDrop}`);
  else console.log(`정산 키 잔액이 충분합니다. ${settler.publicKey.toBase58()}`);

  registry = decodeRegistry((await readAccount(connection, registryKey)).data);
  const state = {
    cluster: 'localnet',
    rpc: LOCALNET_RPC,
    faucetPort: Number(FAUCET_PORT),
    programId: PROGRAM_ID.toBase58(),
    validatorPid: pid,
    ledger: LEDGER,
    accounts: {
      params: paramsKey.toBase58(),
      registry: registryKey.toBase58(),
      authority: authority.publicKey.toBase58(),
      settler: settler.publicKey.toBase58(),
      founders: founders.map((kp) => kp.publicKey.toBase58()),
      founderCounts: registry.counts,
      advertiser: advertiser.publicKey.toBase58(),
      campaign: campaignKey.toBase58(),
      campaignId: CAMPAIGN_ID,
    },
    keys: {
      authority: '.keys/localnet-authority.json',
      settler: '.keys/settler.json',
      founders: GROUP_KEYS,
      advertiser: '.keys/advertiser.json',
    },
  };
  writeFileSync(localnetStatePath(), `${JSON.stringify(state, null, 2)}\n`);
  console.log(`준비 완료. 상태 파일 ${localnetStatePath()}`);
  console.log(`프로그램 ${state.programId}`);
  console.log(`RPC ${state.rpc}`);
  console.log(`정산 키 ${state.accounts.settler}`);
  console.log(`캠페인 ${state.accounts.campaign}`);
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
