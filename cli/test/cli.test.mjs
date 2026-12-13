import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { formatStatusLine, visibleText } from '../lib/format.js';
import { onPrompt, onStop, renderStatus, report, flushQueue, resolveCategory, runDemo } from '../lib/engine.js';
import { installSettings, isJamkkanCommand, uninstallSettings } from '../lib/settings.js';
import { loadLedger, loadState, readQueue, saveConfig, todayPoints } from '../lib/store.js';

const BIN = fileURLToPath(new URL('../bin/jamkkan.js', import.meta.url));
const REAL_HOME = os.homedir();

function stamp(file) {
  try {
    const s = fs.statSync(file);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return 'missing';
  }
}

function realStamp() {
  return [
    stamp(path.join(REAL_HOME, '.claude', 'settings.json')),
    stamp(path.join(REAL_HOME, '.jamkkan', 'state.json')),
    stamp(path.join(REAL_HOME, '.jamkkan', 'config.json')),
    stamp(path.join(REAL_HOME, '.jamkkan', 'queue.jsonl')),
  ].join('|');
}

function freshHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'jamkkan-'));
}

function run(home, args, input) {
  return spawnSync(process.execPath, [BIN, ...args], {
    env: { ...process.env, HOME: home, JAMKKAN_NO_OPEN: '1' },
    input,
    encoding: 'utf8',
  });
}

function walk(dir) {
  if (!fs.existsSync(dir)) return '';
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) out.push(walk(full));
    else out.push(fs.readFileSync(full, 'utf8'));
  }
  return out.join('\n');
}

function settingsOf(home) {
  return JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));
}

test('실제 사용자 홈은 테스트가 바꾸지 않음', async (t) => {
  const before = realStamp();
  t.after(() => assert.equal(realStamp(), before));
});

test('classify 연동: 프롬프트는 분류에만 쓰고 상태에 남기지 않음', async () => {
  const before = realStamp();
  const home = freshHome();
  const proj = path.join(home, 'proj');
  fs.mkdirSync(proj);
  fs.writeFileSync(path.join(proj, 'Cargo.toml'), 'secret-token-cargo = "do-not-leak"\n');
  fs.writeFileSync(path.join(proj, 'package.json'), JSON.stringify({
    dependencies: { react: '1.0.0', 'left-pad': '1.0.0' },
    scripts: { leak: 'super-secret-script' },
  }));
  const marker = '자기소개서 면접 준비 UNIQUEPROMPT';
  const res = run(home, ['prompt-submit'], JSON.stringify({
    hook_event_name: 'UserPromptSubmit',
    prompt: marker,
    cwd: proj,
    session_id: 's1',
    transcript_path: '/tmp/jamkkan-no-such-transcript.jsonl',
  }));
  assert.equal(res.status, 0);
  assert.equal(res.stdout, '');
  const state = loadState(home);
  assert.equal(state.thinking, true);
  assert.equal(state.category, 'career.job');
  assert.equal(state.projectLang, 'node');
  assert.ok(state.ad?.id);
  const dumped = walk(path.join(home, '.jamkkan'));
  assert.equal(dumped.includes(marker), false);
  assert.equal(dumped.includes('do-not-leak'), false);
  assert.equal(dumped.includes('super-secret-script'), false);
  assert.equal(dumped.includes('left-pad'), false);
  assert.equal(dumped.includes('transcript'), false);
  assert.equal(resolveCategory({ prompt: 'React 컴포넌트 tailwind', cwd: proj }).category, 'dev.frontend');
  const hinted = await onPrompt({ prompt: '안녕', cwd: proj }, home);
  assert.equal(hinted.category, 'dev.frontend');
  assert.equal(JSON.stringify(hinted).includes('안녕'), false);
  const rustDir = path.join(home, 'rust');
  fs.mkdirSync(rustDir);
  fs.writeFileSync(path.join(rustDir, 'Cargo.toml'), '[package]\nname = "hidden-crate"\n');
  assert.equal(resolveCategory({ prompt: '안녕', cwd: rustDir }).category, 'dev.web3');
  assert.equal(realStamp(), before);
});

test('install 병합: 기존 키 유지, 남의 statusLine은 --force 전엔 유지', () => {
  const before = realStamp();
  const home = freshHome();
  const file = path.join(home, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const original = `${JSON.stringify({
    model: 'opus',
    permissions: { allow: ['Bash'] },
    hooks: {
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo keep' }] }],
      UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'echo user-hook' }] }],
    },
  }, null, 2)}\n`;
  fs.writeFileSync(file, original);

  const first = installSettings(home);
  assert.equal(first.code, 0);
  assert.equal(fs.readFileSync(`${file}.jamkkan.bak`, 'utf8'), original);
  const merged = settingsOf(home);
  assert.equal(merged.model, 'opus');
  assert.deepEqual(merged.permissions, { allow: ['Bash'] });
  assert.equal(merged.hooks.PreToolUse[0].hooks[0].command, 'echo keep');
  assert.equal(merged.hooks.UserPromptSubmit.some((g) => g.hooks.some((h) => h.command === 'echo user-hook')), true);
  assert.equal(merged.statusLine.type, 'command');
  assert.equal(merged.statusLine.refreshInterval, 1);
  assert.equal(isJamkkanCommand(merged.statusLine.command), true);
  assert.match(merged.statusLine.command, /statusline$/);
  const promptHooks = merged.hooks.UserPromptSubmit.flatMap((g) => g.hooks.map((h) => h.command));
  const stopHooks = merged.hooks.Stop.flatMap((g) => g.hooks.map((h) => h.command));
  assert.equal(promptHooks.filter((c) => isJamkkanCommand(c)).length, 1);
  assert.equal(stopHooks.filter((c) => isJamkkanCommand(c)).length, 1);

  installSettings(home);
  const again = settingsOf(home);
  const promptAgain = again.hooks.UserPromptSubmit.flatMap((g) => g.hooks.map((h) => h.command));
  assert.equal(promptAgain.filter((c) => isJamkkanCommand(c)).length, 1);

  const blockedHome = freshHome();
  const blockedFile = path.join(blockedHome, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(blockedFile), { recursive: true });
  const foreign = `${JSON.stringify({ theme: 'dark', statusLine: { type: 'command', command: 'jq -r .model.display_name' } }, null, 2)}\n`;
  fs.writeFileSync(blockedFile, foreign);
  const denied = installSettings(blockedHome);
  assert.equal(denied.code, 2);
  assert.match(denied.message, /--force/);
  assert.equal(fs.readFileSync(blockedFile, 'utf8'), foreign);
  assert.equal(fs.existsSync(`${blockedFile}.jamkkan.bak`), false);

  const forced = installSettings(blockedHome, { force: true });
  assert.equal(forced.code, 0);
  assert.equal(fs.readFileSync(`${blockedFile}.jamkkan.bak`, 'utf8'), foreign);
  assert.equal(isJamkkanCommand(settingsOf(blockedHome).statusLine.command), true);
  assert.equal(settingsOf(blockedHome).theme, 'dark');

  const cliHome = freshHome();
  const cli = run(cliHome, ['install']);
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(settingsOf(cliHome).statusLine.type, 'command');
  assert.match(cli.stdout, /등록했습니다/);

  const removed = uninstallSettings(home);
  assert.equal(removed.code, 0);
  const left = settingsOf(home);
  assert.equal(left.statusLine, undefined);
  assert.equal(left.model, 'opus');
  assert.equal(left.hooks.PreToolUse[0].hooks[0].command, 'echo keep');
  assert.equal(left.hooks.UserPromptSubmit[0].hooks[0].command, 'echo user-hook');
  assert.equal(left.hooks.Stop, undefined);

  fs.writeFileSync(file, '{ nope');
  const bad = installSettings(home);
  assert.equal(bad.code, 1);
  assert.equal(fs.readFileSync(file, 'utf8'), '{ nope');
  assert.equal(realStamp(), before);
});

test('statusline: stdin 세션 JSON을 읽고 첫 줄만, ANSI와 OSC 8', async () => {
  const before = realStamp();
  const home = freshHome();
  const idle = run(home, ['statusline'], JSON.stringify({
    session_id: 'abc',
    model: { id: 'claude', display_name: 'Opus' },
    cwd: '/tmp',
    workspace: { current_dir: '/tmp', project_dir: '/tmp' },
    session_name: 'SESSIONMARKER-idle',
  }));
  assert.equal(idle.status, 0);
  assert.equal(idle.stdout.split('\n').filter(Boolean).length, 1);
  assert.match(visibleText(idle.stdout).trim(), /^잠깐 · 오늘 0P$/);
  assert.match(idle.stdout, /\u001b\[32m/);
  assert.equal(idle.stdout.includes('SESSIONMARKER-idle'), false);

  run(home, ['prompt-submit'], JSON.stringify({
    hook_event_name: 'UserPromptSubmit',
    prompt: 'React 컴포넌트 tailwind로 고쳐줘',
    cwd: home,
  }));
  const live = run(home, ['statusline'], JSON.stringify({ session_id: 'abc', session_name: 'SESSIONMARKER-live' }));
  assert.equal(live.status, 0);
  const lines = live.stdout.split('\n').filter(Boolean);
  assert.equal(lines.length, 1);
  assert.match(live.stdout, /\u001b\]8;;https:\/\/example\.com\/\?c=/);
  assert.match(live.stdout, /\u001b\[33m/);
  const shown = visibleText(live.stdout.trim());
  assert.match(shown, /^\[광고\] .+ · .+ → jamkkan open · 오늘 0P$/);
  assert.equal(shown.includes('tailwind'), false);
  assert.equal(shown.includes('SESSIONMARKER-live'), false);
  assert.equal(walk(path.join(home, '.jamkkan')).includes('SESSIONMARKER-live'), false);

  const sample = formatStatusLine({
    thinking: true,
    ad: { advertiser: '원티드', title: '프론트엔드 채용 32건', url: 'https://example.com/ad' },
  }, 42);
  assert.equal(visibleText(sample), '[광고] 원티드 · 프론트엔드 채용 32건 → jamkkan open · 오늘 42P');
  assert.equal(realStamp(), before);
});

test('큐: 서버가 없으면 적재, 살아나면 허용 필드만 재전송', async () => {
  const before = realStamp();
  const home = freshHome();
  saveConfig(home, { server: 'http://127.0.0.1:9', floor: 0, maxPerHour: 30 });
  const ad = {
    id: 'c_test',
    advertiser: '예시',
    title: '테스트',
    url: 'https://example.com/c_test',
    cpmKrw: 100000,
    cpcKrw: 10,
  };
  const now = Date.now();
  await onPrompt({ prompt: 'docker kubernetes 배포', cwd: home }, home, now);
  const state = loadState(home);
  assert.equal(state.category, 'dev.infra');
  saveConfig(home, { server: 'http://127.0.0.1:9' });
  const missed = await onStop({}, home, now + 4999);
  assert.equal(missed.points, 0);
  assert.equal(readQueue(home).length, 0);

  await onPrompt({ prompt: 'docker kubernetes 배포', cwd: home }, home, now);
  const credited = await onStop({}, home, now + 5000);
  assert.ok(credited.points > 0);
  assert.equal(credited.queued, true);
  const rows = readQueue(home);
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['anonId', 'campaignId', 'kind', 'nonce', 'surface', 'ts']);
  assert.equal(rows[0].kind, 'view');
  assert.equal(rows[0].surface, 'cli');
  assert.equal(rows[0].campaignId, loadState(home).ad.id);
  assert.equal(JSON.stringify(rows[0]).includes('docker'), false);
  assert.equal(JSON.stringify(rows[0]).includes('category'), false);

  let got = 0;
  for (let i = 0; i < 6; i += 1) {
    const result = await report(home, ad, 'view', now + 6000 + i);
    got += result.points;
  }
  assert.equal(todayPoints(loadLedger(home), now + 6000), 300);
  assert.equal(got, 300 - credited.points);
  const capped = readQueue(home);
  assert.ok(capped.length >= 1);
  assert.ok(capped.length < 8);

  const received = [];
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/impressions') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        received.push(JSON.parse(body));
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
      });
      return;
    }
    if (req.url === '/ads') {
      res.end('[]');
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  saveConfig(home, { server: `http://127.0.0.1:${port}` });
  const flushed = await flushQueue(home, { limit: 20 });
  server.close();
  assert.equal(flushed.left, 0);
  assert.equal(readQueue(home).length, 0);
  assert.equal(received.length, capped.length);
  for (const body of received) {
    assert.deepEqual(Object.keys(body).sort(), ['anonId', 'campaignId', 'kind', 'nonce', 'surface', 'ts']);
    assert.equal(body.surface, 'cli');
  }
  const line = renderStatus(home, now + 6000);
  assert.match(visibleText(line), /오늘 300P/);
  assert.equal(realStamp(), before);
});

test('demo는 3초 흐름을 보여주고 프롬프트를 저장하지 않음', async () => {
  const before = realStamp();
  const home = freshHome();
  const lines = [];
  const result = await runDemo(home, { waitMs: 40, log: (line) => lines.push(line) });
  assert.equal(result.points, 0);
  const text = lines.join('');
  assert.match(text, /\[시연\] 프롬프트 제출/);
  assert.match(text, /분류: 프론트엔드/);
  assert.match(text, /\[광고\]/);
  assert.match(text, /5초 미만/);
  assert.equal(text.includes('tailwind'), false);
  assert.equal(loadState(home).thinking, false);
  assert.equal(realStamp(), before);
});

test('jamkkan demo 명령이 6초 시연 후 포인트를 적립함', async () => {
  const before = realStamp();
  const home = freshHome();
  const res = run(home, ['demo']);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /\[시연\] 프롬프트 제출/);
  assert.match(res.stdout, /응답 종료. 노출 \d+(?:\.\d+)?P/);
  assert.match(res.stdout, /\u001b\]8;;/);
  assert.equal(res.stdout.includes('tailwind'), false);
  assert.equal(loadState(home).thinking, false);
  assert.equal(realStamp(), before);
});
