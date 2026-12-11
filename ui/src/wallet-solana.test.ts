import assert from 'node:assert/strict'
import test from 'node:test'
import bs58 from 'bs58'
import { Keypair, SystemProgram, Transaction } from '@solana/web3.js'
import { createKeypair, fetchProof, importKeypair, runClaim, signSerialized } from './wallet-solana.ts'

function unsignedTx(payer: Keypair) {
  const tx = new Transaction()
  tx.feePayer = payer.publicKey
  tx.recentBlockhash = Keypair.generate().publicKey.toBase58()
  tx.add(SystemProgram.transfer({
    fromPubkey: payer.publicKey,
    toPubkey: Keypair.generate().publicKey,
    lamports: 1,
  }))
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64')
}

test('만든 키로 서명 안 된 거래에 서명한다', () => {
  const made = createKeypair()
  const imported = importKeypair(made.secretKey)
  assert.ok(imported)
  assert.equal(imported.publicKey, made.publicKey)
  const fromJson = importKeypair(JSON.stringify([...bs58.decode(made.secretKey)]))
  assert.equal(fromJson?.publicKey, made.publicKey)
  const owner = Keypair.fromSecretKey(bs58.decode(made.secretKey))
  const signed = signSerialized(made.secretKey, unsignedTx(owner))
  assert.equal(Transaction.from(signed.raw).verifySignatures(), true)
})

test('메인넷 청구는 서버를 부르지 않는다', async () => {
  let called = false
  await assert.rejects(
    () => runClaim({
      anonId: 'preview-anon',
      publicKey: 'wallet',
      secretKey: 'secret',
      serverUrl: 'http://127.0.0.1:47800',
      rpcUrl: 'https://api.mainnet-beta.solana.com',
      fetchImpl: async () => {
        called = true
        return new Response('{}')
      },
    }),
    /메인넷/,
  )
  assert.equal(called, false)
})

test('서버가 꺼지면 안내하고 없는 구간은 본문을 그대로 보이지 않는다', async () => {
  await assert.rejects(
    () => fetchProof('http://127.0.0.1:47800', 'preview-anon', async () => {
      throw new TypeError('failed to fetch')
    }),
    /서버에 연결하지 못했습니다/,
  )
  await assert.rejects(
    () => fetchProof(
      'http://127.0.0.1:47800',
      'preview-anon',
      async () => new Response(JSON.stringify({ error: '없는 경로' }), { status: 404 }),
    ),
    /청구할 정산 구간이 없습니다/,
  )
})

function sponsoredTx(owner: Keypair, payer: Keypair) {
  const tx = new Transaction({
    feePayer: payer.publicKey,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
  })
  tx.add(SystemProgram.transfer({
    fromPubkey: owner.publicKey,
    toPubkey: payer.publicKey,
    lamports: 1,
  }))
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64')
}

test('청구 요청에는 익명 아이디와 주소만 보내고 제출은 서명된 거래만 보낸다', async () => {
  const made = createKeypair()
  const owner = Keypair.fromSecretKey(bs58.decode(made.secretKey))
  const payer = Keypair.generate()
  const bodies: string[] = []
  const result = await runClaim({
    anonId: 'preview-anon',
    publicKey: made.publicKey,
    secretKey: made.secretKey,
    serverUrl: 'http://127.0.0.1:47800',
    rpcUrl: 'http://127.0.0.1:18899',
    fetchImpl: async (url, init) => {
      const body = String(init?.body || '')
      bodies.push(body)
      if (String(url).endsWith('/claim-tx')) {
        return new Response(JSON.stringify({ tx: sponsoredTx(owner, payer) }), { status: 200 })
      }
      const parsed = JSON.parse(body) as { tx?: string }
      const tx = Transaction.from(Buffer.from(parsed.tx || '', 'base64'))
      assert.equal(tx.signatures[0].signature, null)
      assert.ok(tx.signatures.some((row) => row.publicKey.equals(owner.publicKey) && row.signature))
      return new Response(JSON.stringify({
        ok: true,
        signature: 'sigok',
        explorer: 'https://explorer.solana.com/tx/sigok?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899',
      }), { status: 200 })
    },
  })
  const first = JSON.parse(bodies[0]) as Record<string, string>
  assert.deepEqual(Object.keys(first).sort(), ['anonId', 'wallet'])
  assert.equal(first.wallet, made.publicKey)
  assert.equal(Object.hasOwn(first, 'secretKey'), false)
  const second = JSON.parse(bodies[1]) as Record<string, string>
  assert.deepEqual(Object.keys(second), ['tx'])
  assert.equal(Object.hasOwn(second, 'secretKey'), false)
  assert.equal(result.signature, 'sigok')
  assert.equal(
    result.explorer,
    'https://explorer.solana.com/tx/sigok?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899',
  )
})
