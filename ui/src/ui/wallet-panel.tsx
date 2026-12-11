import { useEffect, useRef, useState } from 'react'
import { GlassActionButton, GlassButton, GlassCard } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import type { PanelState } from '@/model'
import { DEFAULT_RPC, clusterAllowed, clusterLabel, formatSol, proofLabel } from '@/wallet-core'
import {
  createKeypair,
  fetchProof,
  importKeypair,
  readBalance,
  requestTestSol,
  runClaim,
  type ProofView,
} from '@/wallet-solana'
import { loadSecret, saveSecret } from '@/wallet-store'

function errText(err: unknown, fallback: string) {
  return err instanceof Error && err.message ? err.message : fallback
}

export function WalletPanel({ state }: { state: PanelState }) {
  const secretRef = useRef<string | null>(null)
  const [publicKey, setPublicKey] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [balance, setBalance] = useState<number | null>(null)
  const [proof, setProof] = useState<ProofView | null>(null)
  const [proofNote, setProofNote] = useState('청구 구간을 확인하는 중')
  const [note, setNote] = useState('')
  const [claimError, setClaimError] = useState('')
  const [signature, setSignature] = useState('')
  const [explorer, setExplorer] = useState('')
  const [copied, setCopied] = useState(false)

  const rpc = state.prefs.rpcUrl || DEFAULT_RPC
  const allowed = clusterAllowed(rpc)
  const anonId = state.anonId || ''

  useEffect(() => {
    let live = true
    loadSecret()
      .then((secret) => {
        if (!live) return
        if (!secret) {
          setReady(true)
          return
        }
        const keys = importKeypair(secret)
        if (!keys) {
          setNote('저장된 비밀키가 올바르지 않습니다. 지갑을 다시 만들어 주세요.')
          setReady(true)
          return
        }
        secretRef.current = keys.secretKey
        setPublicKey(keys.publicKey)
        setReady(true)
      })
      .catch(() => {
        if (!live) return
        setNote('지갑을 불러오지 못했습니다.')
        setReady(true)
      })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!publicKey) return
    let live = true
    readBalance(rpc, publicKey)
      .then((lamports) => {
        if (live) setBalance(lamports)
      })
      .catch((err) => {
        if (live) setNote(errText(err, '잔액을 읽지 못했습니다.'))
      })
    return () => {
      live = false
    }
  }, [publicKey, rpc])

  useEffect(() => {
    let live = true
    setProof(null)
    setProofNote('청구 구간을 확인하는 중')
    fetchProof(state.prefs.serverUrl, anonId)
      .then((view) => {
        if (!live) return
        setProof(view)
        setProofNote('')
      })
      .catch((err) => {
        if (!live) return
        setProof(null)
        setProofNote(errText(err, '청구 구간을 확인하지 못했습니다.'))
      })
    return () => {
      live = false
    }
  }, [state.prefs.serverUrl, anonId])

  async function keep(keys: { publicKey: string; secretKey: string }) {
    secretRef.current = keys.secretKey
    await saveSecret(keys.secretKey)
    setPublicKey(keys.publicKey)
    setBalance(null)
    setImportText('')
    setImportOpen(false)
    setNote('')
    setClaimError('')
    setSignature('')
    setExplorer('')
  }

  async function onCreate() {
    await keep(createKeypair())
  }

  async function onImport() {
    const keys = importKeypair(importText)
    if (!keys) {
      setNote('비밀키를 읽지 못했습니다. base58 또는 숫자 배열을 넣어 주세요.')
      return
    }
    await keep(keys)
  }

  async function onCopy() {
    if (!publicKey) return
    await navigator.clipboard.writeText(publicKey)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1200)
  }

  async function onAirdrop() {
    if (!publicKey) throw new Error('먼저 지갑을 만들어 주세요.')
    setNote('')
    await requestTestSol(rpc, publicKey)
    setBalance(await readBalance(rpc, publicKey))
    setNote('테스트 SOL을 받았습니다.')
  }

  async function onClaim() {
    if (!publicKey || !secretRef.current) {
      throw new Error('먼저 지갑을 만들거나 비밀키를 가져와 주세요.')
    }
    setClaimError('')
    const result = await runClaim({
      anonId,
      publicKey,
      secretKey: secretRef.current,
      serverUrl: state.prefs.serverUrl,
      rpcUrl: rpc,
    })
    setSignature(result.signature)
    setExplorer(result.explorer)
    try {
      const view = await fetchProof(state.prefs.serverUrl, anonId)
      setProof(view)
      setProofNote('')
    } catch (err) {
      setProofNote(errText(err, '청구 구간을 다시 확인하지 못했습니다.'))
    }
    try {
      setBalance(await readBalance(rpc, publicKey))
    } catch {
      // 잔액 재조회 실패는 서명 결과를 가리지 않는다.
    }
  }

  return (
    <div data-screen="wallet" className="flex flex-col gap-3">
      <GlassCard className="w-full p-4 text-neutral-900">
        <p className="text-sm font-semibold">테스트넷 전용 지갑, 실제 자산 넣지 말 것</p>
        <p className="mt-1 text-xs leading-relaxed text-neutral-600">
          {clusterLabel(rpc)} · {rpc}
        </p>
      </GlassCard>

      {!ready ? <p className="text-sm text-neutral-600">지갑을 확인하는 중</p> : null}

      {ready && !publicKey ? (
        <div className="flex flex-col gap-2">
          <GlassButton className="w-full" onClick={onCreate}>
            지갑 만들기
          </GlassButton>
          {importOpen ? (
            <div className="flex flex-col gap-2">
              <GlassInput
                type="password"
                value={importText}
                onValueChange={(value) => setImportText(value ?? '')}
                placeholder="비밀키 (base58 또는 숫자 배열)"
                aria-label="비밀키"
                autoComplete="off"
                spellCheck={false}
                className="w-full"
              />
              <GlassButton onClick={onImport}>가져오기</GlassButton>
            </div>
          ) : (
            <GlassButton className="w-full" onClick={() => setImportOpen(true)}>
              비밀키 가져오기
            </GlassButton>
          )}
        </div>
      ) : null}

      {publicKey ? (
        <GlassCard className="w-full p-4 text-neutral-900">
          <p className="text-xs text-neutral-500">주소</p>
          <p className="mt-1 break-all font-mono text-xs">{publicKey}</p>
          <div className="mt-2">
            <GlassButton size="sm" onClick={onCopy}>
              {copied ? '복사됨' : '주소 복사'}
            </GlassButton>
          </div>
          <p className="mt-3 text-xs text-neutral-500">SOL 잔액</p>
          <p className="text-lg font-semibold">{balance == null ? '확인 중' : formatSol(balance)}</p>
          {allowed ? (
            <div className="mt-3">
              <GlassActionButton
                className="w-full"
                pendingLabel="받는 중"
                successLabel="받음"
                errorLabel="다시 받기"
                resetAfter={1200}
                onAction={onAirdrop}
                onActionError={(err) => setNote(errText(err, '테스트 SOL을 받지 못했습니다.'))}
              >
                테스트 SOL 받기
              </GlassActionButton>
            </div>
          ) : (
            <p className="mt-3 text-sm leading-relaxed text-neutral-700">
              이 주소로는 테스트 SOL을 받지 않습니다. 설정에서 로컬 테스트넷이나 devnet을 쓰세요.
            </p>
          )}
        </GlassCard>
      ) : null}

      <GlassCard className="w-full p-4 text-neutral-900">
        <p className="text-xs text-neutral-500">솔라나 청구</p>
        <p className="mt-1 text-sm leading-relaxed text-neutral-600">수수료는 운영사가 부담합니다.</p>
        <p className="mt-1 text-sm leading-relaxed">{proof ? proofLabel(proof) : proofNote}</p>
        {allowed ? (
          <div className="mt-3">
            <GlassActionButton
              className="w-full"
              pendingLabel="서명 중"
              successLabel="청구됨"
              errorLabel="다시 서명"
              resetAfter={1600}
              onAction={onClaim}
              onActionError={(err) => setClaimError(errText(err, '청구에 실패했습니다.'))}
            >
              포인트 청구 서명
            </GlassActionButton>
          </div>
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-neutral-700">
            이 네트워크로는 청구하지 않습니다. 설정에서 로컬 테스트넷이나 devnet을 쓰세요.
          </p>
        )}
        {claimError ? <p className="mt-2 text-sm leading-relaxed text-neutral-700">{claimError}</p> : null}
        {signature && explorer ? (
          <div className="mt-3 flex flex-col gap-2">
            <p className="break-all font-mono text-xs">{signature}</p>
            <GlassButton asChild size="sm">
              <a href={explorer} target="_blank" rel="noreferrer">
                탐색기에서 보기
              </a>
            </GlassButton>
          </div>
        ) : null}
      </GlassCard>
      {note ? <p className="text-sm leading-relaxed text-neutral-700">{note}</p> : null}
    </div>
  )
}
