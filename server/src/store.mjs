import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function emptyState() {
  return { nonces: new Set(), events: [], daily: Object.create(null), epochs: [] };
}

function plainDaily(daily) {
  const out = {};
  for (const [k, v] of Object.entries(daily)) out[k] = v;
  return out;
}

export function toDisk(state) {
  return {
    nonces: [...state.nonces],
    events: state.events,
    daily: plainDaily(state.daily),
    epochs: state.epochs,
    escrow: state.escrow || null,
    redemptions: state.redemptions || [],
    invoices: state.invoices || [],
  };
}

export function fromDisk(json) {
  const daily = Object.create(null);
  for (const [k, v] of Object.entries(json.daily || {})) daily[k] = v;
  return {
    nonces: new Set(json.nonces || []),
    events: json.events || [],
    daily,
    epochs: json.epochs || [],
    escrow: json.escrow || null,
    redemptions: json.redemptions || [],
    invoices: json.invoices || [],
  };
}

export function loadState(file) {
  if (!existsSync(file)) return emptyState();
  return fromDisk(JSON.parse(readFileSync(file, 'utf8')));
}

export function saveState(file, state) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(toDisk(state)));
  renameSync(tmp, file);
}

export function createStore(file) {
  let state = loadState(file);
  let chain = Promise.resolve();
  function exclusive(fn) {
    const run = chain.then(() => fn(state, (next) => {
      state = next;
      saveState(file, state);
    }));
    chain = run.then(() => {}, () => {});
    return run;
  }
  return { exclusive, snapshot: () => state };
}
