import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import {
  ACCOUNT_SPACE,
  PROGRAM_ID,
  claimIx,
  ixDisc,
  postEpochIx,
} from '../lib/program.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('프로그램 아이디가 키페어·소스·Anchor.toml 과 같다', () => {
  const secret = Uint8Array.from(JSON.parse(readFileSync(join(root, 'target/deploy/jamkkan-keypair.json'), 'utf8')));
  const fromFile = Keypair.fromSecretKey(secret).publicKey.toBase58();
  const src = readFileSync(join(root, 'programs/jamkkan/src/lib.rs'), 'utf8');
  const toml = readFileSync(join(root, 'Anchor.toml'), 'utf8');
  const id = PROGRAM_ID.toBase58();
  assert.equal(fromFile, id);
  assert.match(src, new RegExp(`declare_id!\\("${id}"\\)`));
  assert.equal([...toml.matchAll(new RegExp(id, 'g'))].length, 2);
});

test('명령 판별자는 sha256("global:<이름>") 앞 8바이트다', () => {
  for (const name of ['initialize', 'init_founder', 'post_epoch', 'claim', 'execute']) {
    const want = createHash('sha256').update(`global:${name}`).digest().subarray(0, 8);
    assert.deepEqual(Buffer.from(ixDisc(name)), Buffer.from(want));
  }
});

test('post_epoch 와 claim 직렬화 길이가 borsh 와 맞다', () => {
  const payer = Keypair.generate();
  const root = Buffer.alloc(32, 7);
  const post = postEpochIx(payer.publicKey, 3, root, 1, 2, 3);
  assert.equal(post.data.length, 8 + 8 + 32 + 8 + 8 + 8);
  const proof = [Buffer.alloc(32, 1), Buffer.alloc(32, 2)];
  const claim = claimIx(payer.publicKey, 3, Buffer.alloc(32, 9), 600, proof);
  assert.equal(claim.data.length, 8 + 8 + 32 + 8 + 4 + 64);
  assert.equal(claim.keys.length, 5);
  assert.equal(claim.keys[0].pubkey.toBase58(), payer.publicKey.toBase58());
  assert.equal(claim.keys[0].isSigner, true);
  assert.equal(claim.keys[0].isWritable, false);
  assert.equal(claim.keys[1].pubkey.toBase58(), payer.publicKey.toBase58());
  assert.equal(claim.keys[1].isSigner, true);
  assert.equal(claim.keys[1].isWritable, true);
  assert.equal(ACCOUNT_SPACE.params, 83);
  assert.equal(ACCOUNT_SPACE.registry, 111);
  assert.equal(ACCOUNT_SPACE.epoch, 105);
  assert.equal(ACCOUNT_SPACE.claim, 89);
  assert.equal(ACCOUNT_SPACE.proposal, 72);
});
