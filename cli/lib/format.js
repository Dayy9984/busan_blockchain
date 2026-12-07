// Claude Code 상태 표시줄: ANSI 색 + OSC 8 하이퍼링크. 한 줄.
const ESC = '\u001b';

const COLOR = {
  reset: `${ESC}[0m`,
  dim: `${ESC}[2m`,
  yellow: `${ESC}[33m`,
  green: `${ESC}[32m`,
  cyan: `${ESC}[36m`,
};

export function formatPoints(n) {
  const x = Math.round((Number(n) || 0) * 100) / 100;
  if (Number.isInteger(x)) return String(x);
  return x.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export function osc8(url, text) {
  const safeUrl = String(url || '').replace(/[\u0000-\u001f\u007f]/g, '');
  const label = String(text || '').replace(/[\u0000-\u001f\u007f]/g, '');
  return `${ESC}]8;;${safeUrl}${ESC}\\${label}${ESC}]8;;${ESC}\\`;
}

export function formatStatusLine(state, points) {
  const pts = `${COLOR.green}오늘 ${formatPoints(points)}P${COLOR.reset}`;
  const ad = state?.thinking && state.ad && state.ad.url ? state.ad : null;
  if (ad) {
    const label = `${ad.advertiser} · ${ad.title}`;
    return `${COLOR.yellow}[광고]${COLOR.reset} ${osc8(ad.url, label)} ${COLOR.dim}→${COLOR.reset} ${COLOR.cyan}${osc8(ad.url, 'jamkkan open')}${COLOR.reset} ${COLOR.dim}·${COLOR.reset} ${pts}`;
  }
  if (state?.thinking) {
    return `${COLOR.dim}잠깐${COLOR.reset} ${COLOR.dim}·${COLOR.reset} ${COLOR.yellow}생각 중${COLOR.reset} ${COLOR.dim}·${COLOR.reset} ${pts}`;
  }
  return `${COLOR.dim}잠깐${COLOR.reset} ${COLOR.dim}·${COLOR.reset} ${pts}`;
}

export function visibleText(line) {
  return String(line)
    .replace(new RegExp(`${ESC}\\]8;;.*?${ESC}\\\\`, 'g'), '')
    .replace(new RegExp(`${ESC}\\[[0-9;]*m`, 'g'), '');
}
