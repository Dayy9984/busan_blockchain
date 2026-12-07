// 서버가 없어도 호출부는 로컬로 이어간다. 바디는 허용된 필드만.
export async function postImpression(server, body) {
  try {
    const res = await fetch(new URL('/impressions', server), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(800),
    });
    if (res.status === 409) return 'dup';
    if (res.ok) return 'ok';
    if (res.status >= 400 && res.status < 500) return 'reject';
    return 'down';
  } catch {
    return 'down';
  }
}

export async function fetchAds(server) {
  try {
    const res = await fetch(new URL('/ads', server), { signal: AbortSignal.timeout(800) });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

export async function fetchBalance(server, anonId) {
  try {
    const res = await fetch(new URL(`/balance/${encodeURIComponent(anonId)}`, server), {
      signal: AbortSignal.timeout(800),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (typeof data === 'number') return data;
    if (!data || typeof data !== 'object') return null;
    for (const key of ['points', 'balance', 'total', 'today']) {
      if (typeof data[key] === 'number') return data[key];
    }
    return null;
  } catch {
    return null;
  }
}
