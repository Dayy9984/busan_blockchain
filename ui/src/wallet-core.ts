export const DEFAULT_RPC = 'http://127.0.0.1:18899'

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1'])

export type ClusterKind = 'local' | 'devnet' | 'testnet' | 'other'

export type ProofView = {
  epoch: number | null
  amount: number | null
  points: number | null
  programId: string
}

export function clusterKind(rpc: string): ClusterKind {
  let url: URL
  try {
    url = new URL(rpc.trim())
  } catch {
    return 'other'
  }
  if (url.username || url.password) return 'other'
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'other'
  const host = url.hostname.toLowerCase()
  if (LOOPBACK.has(host)) return 'local'
  if (host === 'api.devnet.solana.com' || host.endsWith('.devnet.solana.com')) return 'devnet'
  if (host === 'api.testnet.solana.com' || host.endsWith('.testnet.solana.com')) return 'testnet'
  return 'other'
}

export function clusterAllowed(rpc: string) {
  const kind = clusterKind(rpc)
  return kind === 'local' || kind === 'devnet' || kind === 'testnet'
}

export function clusterLabel(rpc: string) {
  const kind = clusterKind(rpc)
  if (kind === 'local') return '로컬 테스트넷'
  if (kind === 'devnet') return 'devnet'
  if (kind === 'testnet') return '테스트넷'
  return '허용되지 않은 네트워크'
}

export function formatSol(lamports: number) {
  const sol = lamports / 1_000_000_000
  return `${sol.toLocaleString('ko-KR', { maximumFractionDigits: 4 })} SOL`
}

export function explorerTxUrl(signature: string, rpc = DEFAULT_RPC) {
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}?cluster=custom&customUrl=${encodeURIComponent(rpc)}`
}

export function joinServer(server: string, path: string) {
  return `${String(server || '').trim().replace(/\/$/, '')}${path}`
}

export function proofUrl(server: string, anonId: string) {
  return joinServer(server, `/proof/${encodeURIComponent(anonId)}`)
}

export function claimUrl(server: string) {
  return joinServer(server, '/claim-tx')
}

export function claimSubmitUrl(server: string) {
  return joinServer(server, '/claim-submit')
}

function asNumber(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return value
}

export function readProof(body: unknown): ProofView | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const row = body as Record<string, unknown>
  if (row.ok === false) return null
  const nested = row.data && typeof row.data === 'object' && !Array.isArray(row.data)
    ? row.data as Record<string, unknown>
    : row
  const epoch = asNumber(nested.epoch)
  const amount = asNumber(nested.amount ?? nested.points)
  if (epoch == null && amount == null) return null
  return {
    epoch,
    amount,
    points: amount == null ? null : Math.round(amount) / 100,
    programId: typeof nested.programId === 'string' ? nested.programId : '',
  }
}

export function proofLabel(proof: ProofView) {
  const epoch = proof.epoch == null ? '없음' : String(proof.epoch)
  if (proof.points == null || proof.amount == null) return `구간 ${epoch}`
  const points = proof.points.toLocaleString('ko-KR', { maximumFractionDigits: 2 })
  return `구간 ${epoch} · 청구 가능 ${points}P (장부 ${proof.amount})`
}

export function pickClaimTx(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const row = body as Record<string, unknown>
  for (const key of ['tx', 'transaction', 'claimTx', 'serialized']) {
    const value = row[key]
    if (typeof value === 'string' && value.length > 20) return value
  }
  if (row.data && typeof row.data === 'object') return pickClaimTx(row.data)
  return null
}
