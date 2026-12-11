import bs58 from 'bs58'
import { Buffer } from 'buffer'
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from '@solana/web3.js'
import {
  claimSubmitUrl,
  claimUrl,
  clusterAllowed,
  explorerTxUrl,
  pickClaimTx,
  proofUrl,
  readProof,
  type ProofView,
} from './wallet-core.ts'

type WithBuffer = typeof globalThis & { Buffer?: typeof Buffer }
const root = globalThis as WithBuffer
if (!root.Buffer) root.Buffer = Buffer

export type WalletKeys = { publicKey: string; secretKey: string }

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

const SERVER_DOWN = '서버에 연결하지 못했습니다. 정산 서버가 켜져 있는지 확인해 주세요.'
const RPC_DOWN = '검증기에 연결하지 못했습니다. 로컬 테스트넷(http://127.0.0.1:18899)이 켜져 있는지 확인해 주세요.'

function bytesOf(text: string): Uint8Array | null {
  const raw = text.trim()
  if (!raw || raw.length > 500) return null
  if (raw.startsWith('[')) {
    try {
      const arr = JSON.parse(raw) as unknown
      if (!Array.isArray(arr) || (arr.length !== 64 && arr.length !== 32)) return null
      const bytes = new Uint8Array(arr.length)
      for (let i = 0; i < arr.length; i += 1) {
        const n = arr[i]
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 255) return null
        bytes[i] = n
      }
      return bytes
    } catch {
      return null
    }
  }
  if (!/^[1-9A-HJ-NP-Za-km-z]+$/.test(raw)) return null
  try {
    const decoded = bs58.decode(raw)
    if (decoded.length !== 64 && decoded.length !== 32) return null
    return Uint8Array.from(decoded)
  } catch {
    return null
  }
}

function keypairFrom(bytes: Uint8Array) {
  if (bytes.length === 64) return Keypair.fromSecretKey(bytes)
  return Keypair.fromSeed(bytes)
}

export function createKeypair(): WalletKeys {
  const kp = Keypair.generate()
  return { publicKey: kp.publicKey.toBase58(), secretKey: bs58.encode(kp.secretKey) }
}

export function importKeypair(text: string): WalletKeys | null {
  const bytes = bytesOf(text)
  if (!bytes) return null
  try {
    const kp = keypairFrom(bytes)
    return { publicKey: kp.publicKey.toBase58(), secretKey: bs58.encode(kp.secretKey) }
  } catch {
    return null
  }
}

export function signSerialized(secretKey: string, txBase64: string) {
  const bytes = bytesOf(secretKey)
  if (!bytes) throw new Error('저장된 비밀키가 올바르지 않습니다. 지갑을 다시 만들어 주세요.')
  const signer = keypairFrom(bytes)
  const rawIn = Buffer.from(txBase64, 'base64')
  try {
    const tx = Transaction.from(rawIn)
    tx.partialSign(signer)
    const mine = tx.signatures.find((row) => row.publicKey.equals(signer.publicKey))
    if (!mine?.signature) throw new Error('서명에 실패했습니다. 이 지갑이 거래의 서명자인지 확인해 주세요.')
    const raw = tx.serialize({ requireAllSignatures: false, verifySignatures: false })
    return { raw: Uint8Array.from(raw), signature: bs58.encode(mine.signature) }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('서명에 실패')) throw err
    try {
      const vtx = VersionedTransaction.deserialize(rawIn)
      vtx.sign([signer])
      const sigBytes = vtx.signatures[0]
      if (!sigBytes || sigBytes.every((b) => b === 0)) throw new Error('서명에 실패했습니다.')
      return { raw: Uint8Array.from(vtx.serialize()), signature: bs58.encode(sigBytes) }
    } catch (inner) {
      if (inner instanceof Error && inner.message.startsWith('서명에 실패')) throw inner
      throw new Error('서버가 보낸 거래를 읽지 못했습니다.')
    }
  }
}

function ensureCluster(rpc: string) {
  if (!clusterAllowed(rpc)) {
    throw new Error('메인넷으로는 보내지 않습니다. 설정에서 로컬 테스트넷이나 devnet 주소를 쓰세요.')
  }
}

function connection(rpc: string) {
  return new Connection(rpc, 'confirmed')
}

function explainRpc(err: unknown, fallback: string) {
  const msg = err instanceof Error ? err.message : ''
  if (/insufficient|lamports/i.test(msg)) {
    return new Error('수수료 SOL이 부족합니다. 테스트 SOL을 먼저 받아 주세요.')
  }
  if (/blockhash|expired/i.test(msg)) {
    return new Error('거래 시간이 지났습니다. 다시 서명해 주세요.')
  }
  if (/fetch|ECONNREFUSED|ENOTFOUND|network|failed to fetch|Load failed/i.test(msg)) {
    return new Error(RPC_DOWN)
  }
  return new Error(fallback)
}

export async function readBalance(rpc: string, publicKey: string) {
  try {
    return await connection(rpc).getBalance(new PublicKey(publicKey), 'confirmed')
  } catch (err) {
    throw explainRpc(err, RPC_DOWN)
  }
}

export async function requestTestSol(rpc: string, publicKey: string) {
  ensureCluster(rpc)
  const rpcConn = connection(rpc)
  try {
    const signature = await rpcConn.requestAirdrop(new PublicKey(publicKey), LAMPORTS_PER_SOL)
    const result = await rpcConn.confirmTransaction(signature, 'confirmed')
    if (result.value.err) throw new Error('airdrop rejected')
    return signature
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('메인넷')) throw err
    throw explainRpc(err, '테스트 SOL을 받지 못했습니다. 검증기 faucet이 켜져 있는지 확인해 주세요.')
  }
}

async function requestJson(url: string, init: RequestInit, fetchImpl: FetchLike, ms: number) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    const res = await fetchImpl(url, { ...init, signal: ctrl.signal, cache: 'no-store' })
    const text = await res.text()
    let body: unknown = null
    if (text) {
      try {
        body = JSON.parse(text)
      } catch {
        body = null
      }
    }
    return { ok: res.ok, status: res.status, body }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('서버 응답이 너무 늦습니다. 잠시 후 다시 시도해 주세요.')
    }
    throw new Error(SERVER_DOWN)
  } finally {
    clearTimeout(timer)
  }
}

function serverMessage(status: number, body: unknown, fallback: string) {
  if (status === 404) return '청구할 정산 구간이 없습니다. 정산 서버가 켜져 있는지 확인해 주세요.'
  if (body && typeof body === 'object') {
    const err = (body as { error?: unknown }).error
    if (typeof err === 'string' && err.length > 0 && err.length <= 180 && !/prompt|secret|private key/i.test(err)) {
      return err
    }
  }
  return fallback
}

export async function fetchProof(serverUrl: string, anonId: string, fetchImpl: FetchLike = fetch): Promise<ProofView> {
  if (!anonId) throw new Error('익명 아이디를 아직 받지 못했습니다. 사이드 패널을 다시 열어 주세요.')
  const res = await requestJson(proofUrl(serverUrl, anonId), { method: 'GET' }, fetchImpl, 8000)
  if (!res.ok) throw new Error(serverMessage(res.status, res.body, '청구 가능한 포인트를 받지 못했습니다.'))
  const proof = readProof(res.body)
  if (!proof) throw new Error('서버 응답에서 청구 구간을 찾지 못했습니다.')
  return proof
}

export type ClaimInput = {
  anonId: string
  publicKey: string
  secretKey: string
  serverUrl: string
  rpcUrl: string
  fetchImpl?: FetchLike
}

function pickSignature(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ''
  const row = body as Record<string, unknown>
  return typeof row.signature === 'string' ? row.signature : ''
}

function pickExplorer(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ''
  const row = body as Record<string, unknown>
  return typeof row.explorer === 'string' ? row.explorer : ''
}

export async function runClaim(input: ClaimInput) {
  ensureCluster(input.rpcUrl)
  if (!input.anonId) throw new Error('익명 아이디를 아직 받지 못했습니다. 사이드 패널을 다시 열어 주세요.')
  if (!input.publicKey || !input.secretKey) throw new Error('먼저 지갑을 만들거나 비밀키를 가져와 주세요.')
  const fetchImpl = input.fetchImpl ?? fetch
  const res = await requestJson(
    claimUrl(input.serverUrl),
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ anonId: input.anonId, wallet: input.publicKey }),
    },
    fetchImpl,
    12000,
  )
  if (!res.ok) throw new Error(serverMessage(res.status, res.body, '서버가 청구 거래를 만들지 못했습니다.'))
  const tx = pickClaimTx(res.body)
  if (!tx) throw new Error('서버가 서명할 거래를 보내지 않았습니다.')
  const signed = signSerialized(input.secretKey, tx)
  const submitted = await requestJson(
    claimSubmitUrl(input.serverUrl),
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tx: Buffer.from(signed.raw).toString('base64') }),
    },
    fetchImpl,
    20000,
  )
  if (!submitted.ok) throw new Error(serverMessage(submitted.status, submitted.body, '서버가 청구 거래를 보내지 못했습니다.'))
  const signature = pickSignature(submitted.body)
  if (!signature) throw new Error('서버가 청구 서명을 돌려주지 않았습니다.')
  return { signature, explorer: pickExplorer(submitted.body) || explorerTxUrl(signature, input.rpcUrl) }
}
