import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { localnetStatePath } from '../lib/cluster.mjs';

function commandOf(pid) {
  try {
    return execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' });
  } catch {
    return '';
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

function killValidator(pid) {
  const cmd = commandOf(pid);
  if (!cmd.includes('solana-test-validator')) return false;
  try { process.kill(-Number(pid), 'SIGTERM'); } catch { /* 그룹이 아니면 무시 */ }
  try { process.kill(Number(pid), 'SIGTERM'); } catch { /* 이미 종료 */ }
  return true;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const file = localnetStatePath();
const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
const pids = new Set();
if (state?.validatorPid) pids.add(String(state.validatorPid));
for (const pid of listeners(18899)) pids.add(pid);

let killed = 0;
for (const pid of pids) {
  if (killValidator(pid)) {
    killed += 1;
    console.log(`검증기 종료 신호 ${pid}`);
  }
}

const deadline = Date.now() + 8_000;
while (Date.now() < deadline && listeners(18899).length) {
  for (const pid of listeners(18899)) {
    if (!commandOf(pid).includes('solana-test-validator')) continue;
    try { process.kill(-Number(pid), 'SIGKILL'); } catch { /* 없음 */ }
    try { process.kill(Number(pid), 'SIGKILL'); } catch { /* 없음 */ }
  }
  await sleep(300);
}

if (listeners(18899).some((pid) => commandOf(pid).includes('solana-test-validator'))) {
  console.error('검증기가 아직 18899 를 듣고 있습니다.');
  process.exit(1);
}

if (state) {
  state.validatorPid = null;
  state.running = false;
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}
console.log(killed ? '로컬 검증기를 껐습니다.' : '돌고 있는 잠깐 검증기가 없습니다.');
