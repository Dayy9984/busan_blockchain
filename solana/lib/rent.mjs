export function requiredLamports(parts) {
  const names = ['buffer', 'programData', 'programAccount', 'params', 'registry', 'epoch', 'fees'];
  let total = 0;
  for (const name of names) {
    const n = parts[name];
    if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${name} 임대 값이 올바르지 않습니다`);
    total += n;
  }
  return total;
}

export function formatSol(lamports) {
  const whole = lamports / 1_000_000_000;
  return `${whole.toFixed(6)} SOL`;
}
