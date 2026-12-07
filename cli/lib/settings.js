// ~/.claude/settings.json 병합. 기존 statusLine은 --force 없이 덮지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { claudeSettingsPath } from './store.js';

export function jamkkanBin() {
  return fileURLToPath(new URL('../bin/jamkkan.js', import.meta.url));
}

export function shQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

export function hookCommand(action) {
  return `${shQuote(process.execPath)} ${shQuote(jamkkanBin())} ${action}`;
}

export function isJamkkanCommand(cmd) {
  return typeof cmd === 'string' && /jamkkan\.js['"]?\s+(statusline|prompt-submit|stop)\b/.test(cmd);
}

export function isOurStatusLine(statusLine) {
  return Boolean(statusLine && typeof statusLine === 'object' && isJamkkanCommand(statusLine.command) && statusLine.command.includes('statusline'));
}

function readMaybe(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

function backup(file, raw) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.jamkkan.bak`, raw == null ? '{}\n' : raw);
}

function upsertEvent(groups, command, timeout) {
  if (groups != null && !Array.isArray(groups)) {
    const err = new Error('훅 목록이 배열이 아니라서 중단했습니다. 설정 파일은 그대로입니다.');
    err.code = 'BAD_HOOKS';
    throw err;
  }
  const kept = [];
  for (const group of Array.isArray(groups) ? groups : []) {
    if (!group || typeof group !== 'object' || Array.isArray(group)) {
      kept.push(group);
      continue;
    }
    const hooks = Array.isArray(group.hooks)
      ? group.hooks.filter((hook) => !(hook && isJamkkanCommand(hook.command)))
      : group.hooks;
    if (Array.isArray(group.hooks) && hooks.length === 0) continue;
    kept.push({ ...group, hooks });
  }
  kept.push({ hooks: [{ type: 'command', command, timeout }] });
  return kept;
}

function withOurHooks(settings) {
  const hooks = settings.hooks && typeof settings.hooks === 'object' && !Array.isArray(settings.hooks)
    ? { ...settings.hooks }
    : {};
  return {
    ...hooks,
    UserPromptSubmit: upsertEvent(hooks.UserPromptSubmit, hookCommand('prompt-submit'), 10),
    Stop: upsertEvent(hooks.Stop, hookCommand('stop'), 15),
  };
}

function ourStatusLine(prev) {
  const next = {
    type: 'command',
    command: hookCommand('statusline'),
    refreshInterval: 1,
  };
  if (prev && typeof prev === 'object' && typeof prev.padding === 'number') next.padding = prev.padding;
  return next;
}

export function installSettings(home, { force = false } = {}) {
  const file = claudeSettingsPath(home);
  const existingRaw = readMaybe(file);
  let settings = {};
  if (existingRaw != null) {
    try {
      settings = JSON.parse(existingRaw);
    } catch {
      return { ok: false, code: 1, message: 'settings.json을 읽지 못했습니다. JSON이 아니라서 건드리지 않았습니다.' };
    }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      return { ok: false, code: 1, message: 'settings.json 최상위가 객체가 아니라서 중단했습니다.' };
    }
  }
  if (settings.statusLine && !isOurStatusLine(settings.statusLine) && !force) {
    const cmd = typeof settings.statusLine.command === 'string' ? settings.statusLine.command : '(명령 없음)';
    return {
      ok: false,
      code: 2,
      message: `이미 statusLine이 있습니다. 덮어쓰지 않았습니다.\n현재 명령: ${cmd}\n강제로 바꾸려면: jamkkan install --force`,
    };
  }
  let next;
  try {
    const statusLine = (!settings.statusLine || isOurStatusLine(settings.statusLine) || force)
      ? ourStatusLine(settings.statusLine)
      : settings.statusLine;
    next = { ...settings, statusLine, hooks: withOurHooks(settings) };
  } catch (err) {
    return { ok: false, code: 1, message: err.message || '설정을 병합하지 못했습니다.' };
  }
  const pretty = `${JSON.stringify(next, null, 2)}\n`;
  if (existingRaw != null && existingRaw === pretty) {
    return { ok: true, code: 0, message: '이미 등록되어 있습니다.', file };
  }
  backup(file, existingRaw);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, pretty);
  return { ok: true, code: 0, message: 'Claude Code에 상태 표시줄과 훅을 등록했습니다.\n새 세션부터 적용됩니다.', file };
}

function stripEvent(groups) {
  if (!Array.isArray(groups)) return groups;
  const kept = [];
  for (const group of groups) {
    if (!group || typeof group !== 'object' || Array.isArray(group)) {
      kept.push(group);
      continue;
    }
    const hooks = Array.isArray(group.hooks)
      ? group.hooks.filter((hook) => !(hook && isJamkkanCommand(hook.command)))
      : group.hooks;
    if (Array.isArray(group.hooks) && hooks.length === 0) continue;
    kept.push({ ...group, hooks });
  }
  return kept;
}

export function uninstallSettings(home) {
  const file = claudeSettingsPath(home);
  const existingRaw = readMaybe(file);
  if (existingRaw == null) return { ok: true, code: 0, message: 'Claude 설정 파일이 없습니다.' };
  let settings;
  try {
    settings = JSON.parse(existingRaw);
  } catch {
    return { ok: false, code: 1, message: 'settings.json을 읽지 못했습니다. 제거하지 않았습니다.' };
  }
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return { ok: false, code: 1, message: 'settings.json 최상위가 객체가 아니라서 중단했습니다.' };
  }
  const next = { ...settings };
  if (isOurStatusLine(next.statusLine)) delete next.statusLine;
  if (next.hooks && typeof next.hooks === 'object' && !Array.isArray(next.hooks)) {
    const hooks = { ...next.hooks };
    for (const event of ['UserPromptSubmit', 'Stop']) {
      const stripped = stripEvent(hooks[event]);
      if (Array.isArray(stripped) && stripped.length === 0) delete hooks[event];
      else if (stripped) hooks[event] = stripped;
    }
    if (Object.keys(hooks).length) next.hooks = hooks;
    else delete next.hooks;
  }
  const pretty = `${JSON.stringify(next, null, 2)}\n`;
  if (pretty === existingRaw) return { ok: true, code: 0, message: '제거할 잠깐 설정이 없습니다.', file };
  backup(file, existingRaw);
  fs.writeFileSync(file, pretty);
  return { ok: true, code: 0, message: 'Claude Code에서 잠깐 상태 표시줄과 훅을 제거했습니다.', file };
}
