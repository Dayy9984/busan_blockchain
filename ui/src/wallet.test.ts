import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_RPC as EXTENSION_RPC } from '../../extension/src/prefs.js'
import {
  DEFAULT_RPC,
  clusterAllowed,
  clusterKind,
  explorerTxUrl,
  pickClaimTx,
  proofLabel,
  readProof,
} from './wallet-core.ts'

const SIG = '5'.repeat(88)

test('탐색기 주소는 로컬 검증기를 customUrl 로 넣는다', () => {
  assert.equal(DEFAULT_RPC, 'http://127.0.0.1:18899')
  assert.equal(DEFAULT_RPC, EXTENSION_RPC)
  assert.equal(
    explorerTxUrl(SIG),
    `https://explorer.solana.com/tx/${SIG}?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899`,
  )
})

test('청구 증명 금액은 전이고 화면 포인트는 원이다', () => {
  const proof = readProof({ epoch: 3, amount: 250, programId: 'Prog' })
  assert.ok(proof)
  assert.equal(proof.epoch, 3)
  assert.equal(proof.amount, 250)
  assert.equal(proof.points, 2.5)
  assert.equal(proofLabel(proof), '구간 3 · 청구 가능 2.5P (장부 250)')
  assert.equal(readProof({ ok: false, epoch: 1, amount: 100 }), null)
  assert.equal(readProof({ data: { epoch: 1, points: 100 } })?.points, 1)
})

test('서명할 거래는 알려진 필드에서만 고른다', () => {
  assert.equal(pickClaimTx({ data: { transaction: 'a'.repeat(24) } }), 'a'.repeat(24))
  assert.equal(pickClaimTx({ tx: 'short' }), null)
  assert.equal(pickClaimTx({ nope: 'a'.repeat(24) }), null)
})

test('에어드롭과 전송은 로컬 검증기와 공식 테스트넷만 허용한다', () => {
  assert.equal(clusterKind('http://127.0.0.1:18899'), 'local')
  assert.equal(clusterAllowed('http://localhost:18899'), true)
  assert.equal(clusterAllowed('https://api.devnet.solana.com'), true)
  assert.equal(clusterAllowed('https://example.devnet.solana.com'), true)
  assert.equal(clusterAllowed('https://api.testnet.solana.com'), true)
  assert.equal(clusterAllowed('https://api.mainnet-beta.solana.com'), false)
  assert.equal(clusterAllowed('http://user:pass@127.0.0.1:18899'), false)
  assert.equal(clusterAllowed('javascript:alert(1)'), false)
})
