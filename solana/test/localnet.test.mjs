import test from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, SystemProgram, Transaction } from '@solana/web3.js';
import { ACCOUNT_SPACE, PROGRAM_ID, accountDisc, decodeClaim, ixDisc, u64 } from '../lib/program.mjs';
import { buildUnsignedClaimTx, coSignClaimTx } from '../lib/claim-tx.mjs';
import { explorerTxUrl } from '../lib/cluster.mjs';
import { recordLocalnet } from '../settle.mjs';

test('ClaimRecord 디코더가 claimer 공개키를 읽는다', () => {
  const claimer = Keypair.generate();
  const anon = Buffer.alloc(32, 9);
  const packed = Buffer.concat([
    Buffer.from(accountDisc('ClaimRecord')),
    u64(3),
    anon,
    u64(600),
    claimer.publicKey.toBuffer(),
    Buffer.from([4]),
  ]);
  assert.equal(packed.length, ACCOUNT_SPACE.claim);
  const decoded = decodeClaim(packed);
  assert.equal(decoded.epoch, 3n);
  assert.equal(decoded.amount, 600n);
  assert.equal(decoded.bump, 4);
  assert.equal(decoded.claimer.toBase58(), claimer.publicKey.toBase58());
  assert.equal(decoded.anonHash.equals(anon), true);
});

test('서명 안 된 청구 거래의 수수료 지불자는 사용자 지갑이다', () => {
  const wallet = Keypair.generate();
  const built = buildUnsignedClaimTx({
    wallet: wallet.publicKey.toBase58(),
    epoch: 3,
    anonHash: Buffer.alloc(32, 9).toString('hex'),
    amount: 600,
    proof: [Buffer.alloc(32, 1).toString('hex')],
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
  });
  const tx = Transaction.from(Buffer.from(built.tx, 'base64'));
  assert.equal(tx.feePayer.toBase58(), wallet.publicKey.toBase58());
  assert.equal(tx.signatures[0].signature, null);
  assert.equal(built.accounts[0].name, 'claimer');
  assert.equal(built.accounts[0].pubkey, wallet.publicKey.toBase58());
  assert.equal(built.accounts[0].isSigner, true);
  assert.equal(built.accounts[0].isWritable, false);
  const claimRecord = built.accounts.find((row) => row.name === 'claimRecord');
  assert.equal(claimRecord.isWritable, true);
  assert.equal(built.accounts.find((row) => row.name === 'payer').pubkey, wallet.publicKey.toBase58());
});

test('수수료 지불자를 정산 키로 지정하면 사용자는 서명만 한다', () => {
  const wallet = Keypair.generate();
  const settler = Keypair.generate();
  const built = buildUnsignedClaimTx({
    wallet: wallet.publicKey.toBase58(),
    epoch: 3,
    anonHash: Buffer.alloc(32, 9).toString('hex'),
    amount: 600,
    proof: [Buffer.alloc(32, 1).toString('hex')],
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
    feePayer: settler.publicKey.toBase58(),
  });
  const tx = Transaction.from(Buffer.from(built.tx, 'base64'));
  tx.partialSign(wallet);
  const partial = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
  const signed = coSignClaimTx(partial, settler);
  assert.equal(signed.verifySignatures(), true);
  assert.equal(signed.feePayer.toBase58(), settler.publicKey.toBase58());
  assert.equal(signed.instructions[0].keys[0].isWritable, false);
  assert.equal(signed.instructions[0].keys[1].pubkey.toBase58(), settler.publicKey.toBase58());
  assert.equal(built.accounts.find((row) => row.name === 'payer').pubkey, settler.publicKey.toBase58());
});

test('정산 키는 claim 이 아닌 거래에 서명하지 않는다', () => {
  const settler = Keypair.generate();
  const victim = Keypair.generate();
  const tx = new Transaction({
    feePayer: settler.publicKey,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
  }).add(SystemProgram.transfer({
    fromPubkey: settler.publicKey,
    toPubkey: victim.publicKey,
    lamports: 1,
  }));
  const raw = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
  assert.throws(() => coSignClaimTx(raw, settler), /claim 명령이 아닙니다|다른 프로그램/);
});

test('로컬 탐색기 링크는 커스텀 클러스터 주소다', () => {
  assert.equal(
    explorerTxUrl('SIG', 'localnet', 'http://127.0.0.1:18899'),
    'https://explorer.solana.com/tx/SIG?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899',
  );
});

test('localnet 정산은 post_epoch 를 보내고 메모 프로그램은 쓰지 않는다', async () => {
  const settler = Keypair.generate();
  const root = Buffer.alloc(32, 3);
  const blockhash = Keypair.generate().publicKey.toBase58();
  let raw = null;
  const recorded = await recordLocalnet({
    epoch: 4,
    root: root.toString('hex'),
    user: 10,
    provider: 3,
    ops: 3,
    rpc: 'http://127.0.0.1:18899',
    keypair: settler,
    connection: {
      async getBalance() { return 1_000_000_000; },
      async getLatestBlockhash() {
        return { blockhash, lastValidBlockHeight: 9 };
      },
      async sendRawTransaction(buf) {
        raw = Buffer.from(buf);
        return 'LOCALSIG';
      },
      async confirmTransaction() {
        return { value: { err: null } };
      },
    },
  });
  assert.equal(recorded.status, '기록됨');
  assert.equal(recorded.signature, 'LOCALSIG');
  assert.equal(
    recorded.explorer,
    'https://explorer.solana.com/tx/LOCALSIG?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A18899',
  );
  const tx = Transaction.from(raw);
  assert.equal(tx.instructions.length, 1);
  assert.equal(tx.instructions[0].programId.toBase58(), PROGRAM_ID.toBase58());
  assert.equal(Buffer.compare(tx.instructions[0].data.subarray(0, 8), Buffer.from(ixDisc('post_epoch'))), 0);
});

test('localnet 정산은 이 기기가 아닌 주소를 거부한다', async () => {
  const blocked = await recordLocalnet({
    epoch: 1,
    root: 'aa',
    user: 1,
    provider: 1,
    ops: 1,
    rpc: 'https://api.mainnet-beta.solana.com',
    keypair: Keypair.generate(),
  });
  assert.equal(blocked.status, '기록 보류');
  assert.match(blocked.message, /이 기기/);
  assert.equal(blocked.signature, null);
});
