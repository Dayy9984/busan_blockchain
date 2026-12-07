#!/usr/bin/env node
// 잠깐 CLI. 훅·상태줄은 stdout에 설명 문장을 찍지 않는다(Claude가 맥락으로 읽음).
import os from 'node:os';
import { installSettings, uninstallSettings } from '../lib/settings.js';
import { loadConfig } from '../lib/store.js';
import {
  DEMO_WAIT_MS,
  balanceText,
  flushQueue,
  onPrompt,
  onStop,
  openCurrent,
  prefsText,
  renderStatus,
  runDemo,
  updatePrefs,
} from '../lib/engine.js';

const home = os.homedir();
const USAGE = `잠깐 (jamkkan) — AI가 답하는 동안 상태 표시줄에 광고를 띄웁니다.

사용법
  jamkkan install [--force]     Claude Code 상태 표시줄·훅 등록
  jamkkan uninstall             등록 제거
  jamkkan demo                  가짜 프롬프트 시연 (${DEMO_WAIT_MS / 1000}초)
  jamkkan balance               오늘·누적 포인트
  jamkkan open                  현재 광고 링크 열기 (클릭 적립)
  jamkkan flush                 대기 큐 재전송
  jamkkan prefs                 설정 보기
  jamkkan prefs --floor 5 --server http://localhost:47800
  jamkkan prefs --block travel --unblock travel --max-per-hour 20

상태 파일: ~/.jamkkan/  (config.json, state.json, queue.jsonl)
프롬프트 원문은 저장하지 않습니다. 솔라나 정산은 서버(devnet)가 합니다.
`;

function fail(message, code = 1) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

async function readStdin() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function drainStdin() {
  if (process.stdin.isTTY) return;
  for await (const chunk of process.stdin) void chunk;
}

function optValues(args, name) {
  const out = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === name) {
      const value = args[i + 1];
      if (!value || value.startsWith('--')) fail(`${name} 값이 필요합니다.`);
      out.push(value);
      i += 1;
    }
  }
  return out;
}

function optValue(args, name) {
  const all = optValues(args, name);
  return all.length ? all[all.length - 1] : undefined;
}

function knownOnly(args, allowed) {
  for (const arg of args) {
    if (arg.startsWith('--') && !allowed.includes(arg)) fail(`알 수 없는 옵션: ${arg}\n\n${USAGE}`);
  }
}

function cleanServer(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail('서버 주소가 올바르지 않습니다.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') fail('서버 주소는 http 또는 https여야 합니다.');
  return url.origin;
}

async function prefsCommand(args) {
  knownOnly(args, ['--floor', '--server', '--block', '--unblock', '--max-per-hour']);
  const patch = {};
  const floor = optValue(args, '--floor');
  if (floor != null) {
    const n = Number(floor);
    if (!Number.isFinite(n) || n < 0) fail('최저 단가는 0 이상 숫자여야 합니다.');
    patch.floor = n;
  }
  const server = optValue(args, '--server');
  if (server != null) patch.server = cleanServer(server);
  const max = optValue(args, '--max-per-hour');
  if (max != null) {
    const n = Number(max);
    if (!Number.isInteger(n) || n < 1) fail('시간당 최대는 1 이상 정수여야 합니다.');
    patch.maxPerHour = n;
  }
  const block = optValues(args, '--block');
  const unblock = optValues(args, '--unblock');
  if (block.length || unblock.length) {
    const cur = new Set(loadConfig(home).blocked);
    for (const name of block) cur.add(name);
    for (const name of unblock) cur.delete(name);
    patch.blocked = [...cur];
  }
  const next = Object.keys(patch).length ? updatePrefs(home, patch) : loadConfig(home);
  process.stdout.write(`${prefsText(next)}\n`);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    process.stdout.write(USAGE);
    return;
  }
  if (cmd === 'statusline') {
    await drainStdin();
    process.stdout.write(`${renderStatus(home)}\n`);
    return;
  }
  if (cmd === 'prompt-submit') {
    let input = {};
    try {
      const raw = await readStdin();
      if (raw.trim()) input = JSON.parse(raw);
    } catch {
      return;
    }
    try {
      await onPrompt(input, home);
    } catch {
      // 훅 실패가 사용자 프롬프트를 막지 않게 한다.
    }
    return;
  }
  if (cmd === 'stop') {
    try {
      await drainStdin();
      await onStop({}, home);
    } catch {
      // 응답 종료 훅은 조용히 끝낸다.
    }
    return;
  }
  if (cmd === 'install') {
    knownOnly(args, ['--force']);
    const result = installSettings(home, { force: args.includes('--force') });
    const stream = result.ok ? process.stdout : process.stderr;
    stream.write(`${result.message}\n`);
    process.exitCode = result.code;
    return;
  }
  if (cmd === 'uninstall') {
    knownOnly(args, []);
    const result = uninstallSettings(home);
    const stream = result.ok ? process.stdout : process.stderr;
    stream.write(`${result.message}\n`);
    process.exitCode = result.code;
    return;
  }
  if (cmd === 'demo') {
    knownOnly(args, []);
    await runDemo(home);
    return;
  }
  if (cmd === 'balance') {
    knownOnly(args, []);
    process.stdout.write(`${await balanceText(home)}\n`);
    return;
  }
  if (cmd === 'open') {
    knownOnly(args, []);
    const launch = process.env.JAMKKAN_NO_OPEN !== '1';
    const result = await openCurrent(home, { launch });
    const stream = result.ok ? process.stdout : process.stderr;
    stream.write(`${result.message}\n`);
    process.exitCode = result.ok ? 0 : 1;
    return;
  }
  if (cmd === 'flush') {
    knownOnly(args, []);
    const result = await flushQueue(home);
    if (result.sent === 0 && result.left === 0) process.stdout.write('대기 중인 기록이 없습니다.\n');
    else process.stdout.write(`전송 ${result.sent}건, 남은 ${result.left}건\n`);
    return;
  }
  if (cmd === 'prefs') {
    await prefsCommand(args);
    return;
  }
  fail(`알 수 없는 명령: ${cmd}\n\n${USAGE}`);
}

main().catch((err) => {
  process.stderr.write(`실패: ${err.message || '알 수 없는 오류'}\n`);
  process.exitCode = 1;
});
