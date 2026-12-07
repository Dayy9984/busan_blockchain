export const DEFAULT_RPC = 'http://127.0.0.1:18899';

export const DEFAULT_PREFS = {
  floorKrwPerView: 0,
  blockedCategories: [],
  maxPerHour: 30,
  serverUrl: 'http://localhost:47800',
  rpcUrl: DEFAULT_RPC,
  demoMode: false,
};

function cleanRpc(value, fallback) {
  try {
    const u = new URL(String(value).trim());
    if (u.username || u.password) return fallback;
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return fallback;
    const path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
    return `${u.origin}${path}`;
  } catch {
    return fallback;
  }
}

function cleanServer(value, fallback) {
  try {
    const u = new URL(String(value).trim());
    if (u.username || u.password) return fallback;
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return fallback;
    return u.origin;
  } catch {
    return fallback;
  }
}

export function serverAccepted(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const u = new URL(value.trim());
    if (u.username || u.password) return false;
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return true;
  } catch {
    return false;
  }
}

export function sanitizePrefs(input, base = DEFAULT_PREFS) {
  const src = input && typeof input === 'object' ? input : {};
  const floor = Number(src.floorKrwPerView);
  const max = Number(src.maxPerHour);
  const blocked = Array.isArray(src.blockedCategories)
    ? [...new Set(src.blockedCategories.filter((c) => typeof c === 'string' && c && c.length <= 64))].slice(0, 40)
    : [];
  let demoMode = base.demoMode;
  if (typeof src.demoMode === 'boolean') demoMode = src.demoMode;
  else if (src.demoMode === 'true') demoMode = true;
  else if (src.demoMode === 'false') demoMode = false;
  return {
    floorKrwPerView: Number.isFinite(floor) && floor >= 0 ? floor : 0,
    blockedCategories: blocked,
    maxPerHour: Number.isFinite(max) && max >= 0 ? Math.round(max) : base.maxPerHour,
    serverUrl: cleanServer(src.serverUrl ?? base.serverUrl, base.serverUrl),
    rpcUrl: cleanRpc(src.rpcUrl ?? base.rpcUrl, base.rpcUrl || DEFAULT_RPC),
    demoMode,
  };
}
