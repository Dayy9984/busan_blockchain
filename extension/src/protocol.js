const CONTENT_KEYS = new Set(['type', 'category', 'generating']);
const BANNED = new Set(['prompt', 'text', 'raw', 'bodyText', 'message']);

function banned(obj) {
  if (!obj || typeof obj !== 'object') return false;
  return Object.keys(obj).some((k) => BANNED.has(k));
}

export function knownCategory(code, codes) {
  return typeof code === 'string' && Array.isArray(codes) && codes.includes(code) ? code : 'general';
}

export function acceptContentMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
  if (banned(msg)) return null;
  const keys = Object.keys(msg);
  if (keys.some((k) => !CONTENT_KEYS.has(k))) return null;
  if (msg.type === 'CLASSIFIED' && keys.length === 2 && typeof msg.category === 'string'
    && msg.category.length > 0 && msg.category.length <= 64) {
    return { type: 'CLASSIFIED', category: msg.category };
  }
  if (msg.type === 'GENERATING' && keys.length === 2 && typeof msg.generating === 'boolean') {
    return { type: 'GENERATING', generating: msg.generating };
  }
  return null;
}

export function acceptPanelMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
  if (typeof msg.type !== 'string') return null;
  if (banned(msg)) return null;
  switch (msg.type) {
    case 'HELLO':
    case 'HEARTBEAT':
    case 'OPEN_AD':
    case 'SIM_STOP':
      return Object.keys(msg).length === 1 ? { type: msg.type } : null;
    case 'CONSENT':
      return typeof msg.accepted === 'boolean' ? { type: 'CONSENT', accepted: msg.accepted } : null;
    case 'SIM_START':
      return typeof msg.category === 'string' && msg.category.length > 0 && msg.category.length <= 64
        ? { type: 'SIM_START', category: msg.category }
        : null;
    case 'PREFS':
      if (!msg.prefs || typeof msg.prefs !== 'object' || Array.isArray(msg.prefs)) return null;
      if (banned(msg.prefs)) return null;
      return { type: 'PREFS', prefs: msg.prefs };
    default:
      return null;
  }
}

const ANON_RE = /^[A-Za-z0-9._:-]{1,128}$/;

export function cleanAnonId(value) {
  return typeof value === 'string' && ANON_RE.test(value) ? value : '';
}

function copyWithoutBanned(obj) {
  const next = {};
  for (const key of Object.keys(obj)) {
    if (BANNED.has(key)) continue;
    next[key] = obj[key];
  }
  return next;
}

export function stateForPanel(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
  if (state.type !== 'STATE') return null;
  const next = copyWithoutBanned(state);
  if (next.prefs && typeof next.prefs === 'object' && !Array.isArray(next.prefs)) {
    next.prefs = copyWithoutBanned(next.prefs);
  }
  next.type = 'STATE';
  next.anonId = cleanAnonId(state.anonId);
  return next;
}
