import { createHash } from 'node:crypto';
import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';

export const PROGRAM_ID = new PublicKey('SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA');

// Anchor 계정은 8바이트 판별자 + borsh. 숫자는 programs/jamkkan/src/lib.rs 의 SIZE 와 같다.
export const ACCOUNT_SPACE = {
  params: 8 + 32 + 32 + 2 + 2 + 2 + 4 + 1,
  registry: 8 + 2 * 3 + 32 * 3 + 1,
  epoch: 8 + 8 + 32 + 8 + 8 + 8 + 32 + 1,
  claim: 8 + 8 + 32 + 8 + 32 + 1,
  proposal: 8 + 8 + 32 + 2 + 2 + 2 + 4 + 6 + 6 + 1 + 1,
  program: 36,
  programDataHeader: 45,
  bufferHeader: 37,
};

export function sighash(namespace, name) {
  return createHash('sha256').update(`${namespace}:${name}`).digest().subarray(0, 8);
}

export function ixDisc(name) {
  return sighash('global', name);
}

export function accountDisc(name) {
  return sighash('account', name);
}

function u8(n) {
  const b = Buffer.alloc(1);
  b.writeUInt8(Number(n));
  return b;
}

function u16(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(Number(n));
  return b;
}

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(Number(n));
  return b;
}

export function u64(n) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}

function raw32(buf) {
  const b = Buffer.from(buf);
  if (b.length !== 32) throw new Error('32바이트가 아닙니다');
  return b;
}

function concat(...parts) {
  return Buffer.concat(parts);
}

function meta(pubkey, isSigner, isWritable) {
  return { pubkey, isSigner, isWritable };
}

function ix(name, keys, data) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys,
    data: concat(Buffer.from(ixDisc(name)), data),
  });
}

export function pda(seeds) {
  return PublicKey.findProgramAddressSync(seeds, PROGRAM_ID);
}

export function paramsPda() {
  return pda([Buffer.from('params')]);
}

export function registryPda() {
  return pda([Buffer.from('registry')]);
}

export function memberPda(authority) {
  return pda([Buffer.from('member'), authority.toBuffer()]);
}

export function campaignPda(advertiser, id) {
  return pda([Buffer.from('campaign'), advertiser.toBuffer(), u64(id)]);
}

export function epochPda(epoch) {
  return pda([Buffer.from('epoch'), u64(epoch)]);
}

export function claimPda(epoch, anonHash) {
  return pda([Buffer.from('claim'), u64(epoch), raw32(anonHash)]);
}

export function proposalPda(id) {
  return pda([Buffer.from('proposal'), u64(id)]);
}

export function votePda(proposal, voter) {
  return pda([Buffer.from('vote'), proposal.toBuffer(), voter.toBuffer()]);
}

export function initializeIx(payer, settler) {
  const [params] = paramsPda();
  const [registry] = registryPda();
  return ix('initialize', [
    meta(payer, true, true),
    meta(params, false, true),
    meta(registry, false, true),
    meta(SystemProgram.programId, false, false),
  ], settler.toBuffer());
}

export function initFounderIx(authority, group, founder) {
  const [params] = paramsPda();
  const [registry] = registryPda();
  const [member] = memberPda(founder);
  return ix('init_founder', [
    meta(authority, true, true),
    meta(params, false, false),
    meta(registry, false, true),
    meta(member, false, true),
    meta(SystemProgram.programId, false, false),
  ], concat(u8(group), founder.toBuffer()));
}

export function createCampaignIx(advertiser, id, budget, cpm, bond) {
  const [campaign] = campaignPda(advertiser, id);
  return ix('create_campaign', [
    meta(advertiser, true, true),
    meta(campaign, false, true),
    meta(SystemProgram.programId, false, false),
  ], concat(u64(id), u64(budget), u64(cpm), u64(bond)));
}

export function distributeIx(settler, advertiser, id, amount, provider, ops) {
  const [params] = paramsPda();
  const [campaign] = campaignPda(advertiser, id);
  return ix('distribute', [
    meta(params, false, false),
    meta(settler, true, true),
    meta(advertiser, false, false),
    meta(campaign, false, true),
    meta(provider, false, true),
    meta(ops, false, true),
  ], concat(u64(id), u64(amount)));
}

export function postEpochIx(settler, epoch, root, userTotal, providerTotal, opsTotal) {
  const [params] = paramsPda();
  const [epochRecord] = epochPda(epoch);
  return ix('post_epoch', [
    meta(params, false, false),
    meta(settler, true, true),
    meta(epochRecord, false, true),
    meta(SystemProgram.programId, false, false),
  ], concat(u64(epoch), raw32(root), u64(userTotal), u64(providerTotal), u64(opsTotal)));
}

export function claimIx(claimer, epoch, anonHash, amount, proof, payer = claimer) {
  const claimerKey = claimer instanceof PublicKey ? claimer : new PublicKey(claimer);
  const payerKey = payer instanceof PublicKey ? payer : new PublicKey(payer);
  const [epochRecord] = epochPda(epoch);
  const [claimRecord] = claimPda(epoch, anonHash);
  const siblings = proof.map((p) => raw32(p));
  return ix('claim', [
    meta(claimerKey, true, false),
    meta(payerKey, true, true),
    meta(epochRecord, false, false),
    meta(claimRecord, false, true),
    meta(SystemProgram.programId, false, false),
  ], concat(u64(epoch), raw32(anonHash), u64(amount), u32(siblings.length), ...siblings));
}

export function sponsorMemberIx(sponsor, memberAuthority, group) {
  const [sponsorMember] = memberPda(sponsor);
  const [member] = memberPda(memberAuthority);
  const [registry] = registryPda();
  return ix('sponsor_member', [
    meta(sponsor, true, true),
    meta(sponsorMember, false, false),
    meta(memberAuthority, true, false),
    meta(member, false, true),
    meta(registry, false, true),
    meta(SystemProgram.programId, false, false),
  ], u8(group));
}

export function proposeIx(proposer, id, userBps, providerBps, opsBps, dailyCap) {
  const [member] = memberPda(proposer);
  const [proposal] = proposalPda(id);
  return ix('propose', [
    meta(proposer, true, true),
    meta(member, false, false),
    meta(proposal, false, true),
    meta(SystemProgram.programId, false, false),
  ], concat(u64(id), u16(userBps), u16(providerBps), u16(opsBps), u32(dailyCap)));
}

export function voteIx(voter, proposalId, approve) {
  const [member] = memberPda(voter);
  const [proposal] = proposalPda(proposalId);
  const [vote] = votePda(proposal, voter);
  return ix('vote', [
    meta(voter, true, true),
    meta(member, false, false),
    meta(proposal, false, true),
    meta(vote, false, true),
    meta(SystemProgram.programId, false, false),
  ], u8(approve ? 1 : 0));
}

export function executeIx(crank, proposalId) {
  const [params] = paramsPda();
  const [registry] = registryPda();
  const [proposal] = proposalPda(proposalId);
  return ix('execute', [
    meta(crank, true, true),
    meta(params, false, true),
    meta(registry, false, false),
    meta(proposal, false, true),
  ], Buffer.alloc(0));
}

function expectDisc(buf, name) {
  const want = accountDisc(name);
  if (!buf.subarray(0, 8).equals(want)) throw new Error(`${name} 계정 판별자가 다릅니다`);
}

export function decodeParams(data) {
  const buf = Buffer.from(data);
  expectDisc(buf, 'Params');
  let o = 8;
  const authority = new PublicKey(buf.subarray(o, o += 32));
  const settler = new PublicKey(buf.subarray(o, o += 32));
  const userBps = buf.readUInt16LE(o); o += 2;
  const providerBps = buf.readUInt16LE(o); o += 2;
  const opsBps = buf.readUInt16LE(o); o += 2;
  const dailyCap = buf.readUInt32LE(o); o += 4;
  const bump = buf[o];
  return { authority, settler, userBps, providerBps, opsBps, dailyCap, bump };
}

export function decodeRegistry(data) {
  const buf = Buffer.from(data);
  expectDisc(buf, 'Registry');
  const counts = [buf.readUInt16LE(8), buf.readUInt16LE(10), buf.readUInt16LE(12)];
  const founders = [0, 1, 2].map((i) => new PublicKey(buf.subarray(14 + i * 32, 46 + i * 32)));
  return { counts, founders, bump: buf[110] };
}

export function decodeCampaign(data) {
  const buf = Buffer.from(data);
  expectDisc(buf, 'Campaign');
  let o = 8;
  const advertiser = new PublicKey(buf.subarray(o, o += 32));
  const id = buf.readBigUInt64LE(o); o += 8;
  const budget = buf.readBigUInt64LE(o); o += 8;
  const cpm = buf.readBigUInt64LE(o); o += 8;
  const bond = buf.readBigUInt64LE(o); o += 8;
  return { advertiser, id, budget, cpm, bond, bump: buf[o] };
}

export function decodeEpoch(data) {
  const buf = Buffer.from(data);
  expectDisc(buf, 'EpochRecord');
  let o = 8;
  const epoch = buf.readBigUInt64LE(o); o += 8;
  const merkleRoot = Buffer.from(buf.subarray(o, o += 32));
  const userTotal = buf.readBigUInt64LE(o); o += 8;
  const providerTotal = buf.readBigUInt64LE(o); o += 8;
  const opsTotal = buf.readBigUInt64LE(o); o += 8;
  const poster = new PublicKey(buf.subarray(o, o += 32));
  return { epoch, merkleRoot, userTotal, providerTotal, opsTotal, poster, bump: buf[o] };
}

export function decodeClaim(data) {
  const buf = Buffer.from(data);
  expectDisc(buf, 'ClaimRecord');
  if (buf.length < ACCOUNT_SPACE.claim) throw new Error('ClaimRecord 길이가 짧습니다');
  let o = 8;
  const epoch = buf.readBigUInt64LE(o); o += 8;
  const anonHash = Buffer.from(buf.subarray(o, o += 32));
  const amount = buf.readBigUInt64LE(o); o += 8;
  const claimer = new PublicKey(buf.subarray(o, o += 32));
  return { epoch, anonHash, amount, claimer, bump: buf[o] };
}

export function decodeProposal(data) {
  const buf = Buffer.from(data);
  expectDisc(buf, 'Proposal');
  if (buf.length < ACCOUNT_SPACE.proposal) throw new Error('Proposal 길이가 짧습니다');
  let o = 8;
  const id = buf.readBigUInt64LE(o); o += 8;
  const proposer = new PublicKey(buf.subarray(o, o += 32));
  const userBps = buf.readUInt16LE(o); o += 2;
  const providerBps = buf.readUInt16LE(o); o += 2;
  const opsBps = buf.readUInt16LE(o); o += 2;
  const dailyCap = buf.readUInt32LE(o); o += 4;
  const yes = [buf.readUInt16LE(o), buf.readUInt16LE(o + 2), buf.readUInt16LE(o + 4)];
  o += 6;
  const no = [buf.readUInt16LE(o), buf.readUInt16LE(o + 2), buf.readUInt16LE(o + 4)];
  o += 6;
  const executed = buf[o] === 1;
  o += 1;
  return { id, proposer, userBps, providerBps, opsBps, dailyCap, yes, no, executed, bump: buf[o] };
}
