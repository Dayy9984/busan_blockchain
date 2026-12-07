const KEY = 'jamkkanWallet'

type Area = {
  get: (keys: string[], cb: (data: Record<string, unknown>) => void) => void
  set: (items: Record<string, unknown>, cb: () => void) => void
}

function chromeArea(): Area | null {
  const root = globalThis as {
    chrome?: { runtime?: { id?: string }; storage?: { local?: Area } }
  }
  const area = root.chrome?.storage?.local
  if (!root.chrome?.runtime?.id || !area) return null
  return area
}

function secretOf(value: unknown) {
  if (!value || typeof value !== 'object') return null
  const secret = (value as { secretKey?: unknown }).secretKey
  if (typeof secret !== 'string' || secret.length < 32 || secret.length > 200) return null
  return secret
}

export async function loadSecret() {
  const area = chromeArea()
  if (area) {
    const data = await new Promise<Record<string, unknown>>((resolve) => {
      area.get([KEY], (row) => resolve(row || {}))
    })
    return secretOf(data[KEY])
  }
  try {
    return secretOf(JSON.parse(localStorage.getItem(KEY) || 'null'))
  } catch {
    return null
  }
}

export async function saveSecret(secretKey: string) {
  const value = { v: 1, secretKey }
  const area = chromeArea()
  if (area) {
    await new Promise<void>((resolve) => {
      area.set({ [KEY]: value }, () => resolve())
    })
    return
  }
  localStorage.setItem(KEY, JSON.stringify(value))
}
