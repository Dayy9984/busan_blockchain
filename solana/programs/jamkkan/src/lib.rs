use anchor_lang::prelude::*;
use anchor_lang::solana_program::program::invoke_signed;
use anchor_lang::solana_program::system_instruction;

mod merkle;

declare_id!("SiWizdaPYwPQo1Z4EcocScrsJAD7mTSCSLSpSvcFqxA");

pub const GROUP_USER: u8 = 0;
pub const GROUP_PROVIDER: u8 = 1;
pub const GROUP_OPS: u8 = 2;

#[program]
pub mod jamkkan {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>, settler: Pubkey) -> Result<()> {
        let params = &mut ctx.accounts.params;
        params.authority = ctx.accounts.payer.key();
        params.settler = settler;
        params.user_bps = 6000;
        params.provider_bps = 2000;
        params.ops_bps = 2000;
        params.daily_cap = 300;
        params.bump = ctx.bumps.params;

        let registry = &mut ctx.accounts.registry;
        registry.counts = [0, 0, 0];
        registry.founders = [Pubkey::default(); 3];
        registry.bump = ctx.bumps.registry;
        Ok(())
    }

    /// 그룹당 창립 멤버 한 명. 한 명령에 계정을 몰으면 SBF 스택을 넘는다.
    pub fn init_founder(ctx: Context<InitFounder>, group: u8, founder: Pubkey) -> Result<()> {
        require!(group < 3, JamkkanError::BadGroup);
        require!(
            ctx.accounts.authority.key() == ctx.accounts.params.authority,
            JamkkanError::NotAuthority
        );
        let idx = group as usize;
        require!(ctx.accounts.registry.counts[idx] == 0, JamkkanError::FounderSet);
        for other in 0..3 {
            if other != idx && ctx.accounts.registry.counts[other] > 0 {
                require!(
                    ctx.accounts.registry.founders[other] != founder,
                    JamkkanError::SameFounder
                );
            }
        }
        ctx.accounts.registry.founders[idx] = founder;
        ctx.accounts.registry.counts[idx] = 1;
        set_member(&mut ctx.accounts.member, group, founder, ctx.bumps.member);
        Ok(())
    }

    pub fn sponsor_member(ctx: Context<SponsorMember>, group: u8) -> Result<()> {
        require!(group < 3, JamkkanError::BadGroup);
        require!(ctx.accounts.sponsor_member.group == group, JamkkanError::BadGroup);
        let member = &mut ctx.accounts.member;
        member.group = group;
        member.authority = ctx.accounts.member_authority.key();
        member.bump = ctx.bumps.member;
        ctx.accounts.registry.counts[group as usize] =
            ctx.accounts.registry.counts[group as usize].checked_add(1).ok_or(JamkkanError::Overflow)?;
        Ok(())
    }

    /// 광고비와 보증금을 캠페인 계정에 예치한다. 단위는 람포트.
    pub fn create_campaign(
        ctx: Context<CreateCampaign>,
        id: u64,
        budget: u64,
        cpm: u64,
        bond: u64,
    ) -> Result<()> {
        let deposit = budget.checked_add(bond).ok_or(JamkkanError::Overflow)?;
        require!(deposit > 0, JamkkanError::EmptyDeposit);
        // 데이터가 있는 계정으로는 system transfer 가 안 된다.
        // 프로그램은 시스템 소유 계정의 잔액을 직접 깎을 수도 없다.
        // 그래서 계정을 만들 때 임대료와 예치를 한 번에 넣는다.
        let space = 8 + Campaign::SIZE;
        let rent_lamports = Rent::get()?.minimum_balance(space);
        let lamports = rent_lamports.checked_add(deposit).ok_or(JamkkanError::Overflow)?;
        let bump = ctx.bumps.campaign;
        let id_bytes = id.to_le_bytes();
        let signer_seeds: &[&[u8]] = &[
            b"campaign",
            ctx.accounts.advertiser.key.as_ref(),
            &id_bytes,
            &[bump],
        ];
        invoke_signed(
            &system_instruction::create_account(
                ctx.accounts.advertiser.key,
                ctx.accounts.campaign.key,
                lamports,
                space as u64,
                &crate::ID,
            ),
            &[
                ctx.accounts.advertiser.to_account_info(),
                ctx.accounts.campaign.to_account_info(),
                ctx.accounts.system_program.to_account_info(),
            ],
            &[signer_seeds],
        )?;
        let record = Campaign {
            advertiser: ctx.accounts.advertiser.key(),
            id,
            budget,
            cpm,
            bond,
            bump,
        };
        let mut data = ctx.accounts.campaign.try_borrow_mut_data()?;
        record.try_serialize(&mut &mut data[..])?;
        Ok(())
    }

    /// 구간 머클 루트와 세 몫 합계를 기록한다. 토큰은 움직이지 않는다.
    pub fn post_epoch(
        ctx: Context<PostEpoch>,
        epoch: u64,
        merkle_root: [u8; 32],
        user_total: u64,
        provider_total: u64,
        ops_total: u64,
    ) -> Result<()> {
        require!(ctx.accounts.settler.key() == ctx.accounts.params.settler, JamkkanError::NotSettler);
        let record = &mut ctx.accounts.epoch_record;
        record.epoch = epoch;
        record.merkle_root = merkle_root;
        record.user_total = user_total;
        record.provider_total = provider_total;
        record.ops_total = ops_total;
        record.poster = ctx.accounts.settler.key();
        record.bump = ctx.bumps.epoch_record;
        Ok(())
    }

    /// 포인트 장부 확정. 보상 토큰 전송은 없다. anon_hash 는 sha256(anonId).
    /// claimer 는 서명만 한다. 거래 수수료와 ClaimRecord 임대료는 payer 가 낸다.
    /// 같은 (epoch, anon_hash) 는 시드가 같아 한 번만 만들어진다.
    pub fn claim(
        ctx: Context<Claim>,
        epoch: u64,
        anon_hash: [u8; 32],
        amount: u64,
        proof: Vec<[u8; 32]>,
    ) -> Result<()> {
        require!(proof.len() <= 16, JamkkanError::ProofTooLong);
        require!(ctx.accounts.epoch_record.epoch == epoch, JamkkanError::BadEpoch);
        let leaf = merkle::leaf(&anon_hash, epoch, amount);
        require!(
            merkle::verify(leaf, &proof, ctx.accounts.epoch_record.merkle_root),
            JamkkanError::BadProof
        );
        let claim = &mut ctx.accounts.claim_record;
        claim.epoch = epoch;
        claim.anon_hash = anon_hash;
        claim.amount = amount;
        claim.claimer = ctx.accounts.claimer.key();
        claim.bump = ctx.bumps.claim_record;
        Ok(())
    }

    /// 에스크로 집행. 캠페인에 잠긴 광고비에서 정산액(amount, 람포트)을 꺼내
    /// 파트너 몫과 운영 몫을 즉시 보낸다. 사용자 몫은 계정에 남긴다 —
    /// 국내 트랙은 포인트(무상 리워드)로 이미 지급됐고, 해외 트랙은 이 잔여분이
    /// USDC 청구 지급 재원이다. 실서비스는 SPL USDC 잔고로 같은 흐름을 돌린다.
    pub fn distribute(ctx: Context<Distribute>, id: u64, amount: u64) -> Result<()> {
        require!(ctx.accounts.settler.key() == ctx.accounts.params.settler, JamkkanError::NotSettler);
        let params = &ctx.accounts.params;
        let provider_amount = (amount as u128)
            .checked_mul(params.provider_bps as u128).ok_or(JamkkanError::Overflow)?
            / 10_000u128;
        let ops_amount = (amount as u128)
            .checked_mul(params.ops_bps as u128).ok_or(JamkkanError::Overflow)?
            / 10_000u128;
        let total_out = provider_amount.checked_add(ops_amount).ok_or(JamkkanError::Overflow)? as u64;
        require!(total_out > 0, JamkkanError::EmptyDeposit);
        let rent = Rent::get()?.minimum_balance(8 + Campaign::SIZE);
        let camp = ctx.accounts.campaign.to_account_info();
        let balance = camp.lamports();
        require!(balance >= rent.checked_add(total_out).ok_or(JamkkanError::Overflow)?, JamkkanError::InsufficientEscrow);
        **camp.try_borrow_mut_lamports()? -= total_out;
        **ctx.accounts.provider.try_borrow_mut_lamports()? += provider_amount as u64;
        **ctx.accounts.ops.try_borrow_mut_lamports()? += ops_amount as u64;
        Ok(())
    }

    pub fn propose(
        ctx: Context<Propose>,
        id: u64,
        user_bps: u16,
        provider_bps: u16,
        ops_bps: u16,
        daily_cap: u32,
    ) -> Result<()> {
        let sum = user_bps as u32 + provider_bps as u32 + ops_bps as u32;
        require!(sum == 10_000, JamkkanError::BadBps);
        require!(daily_cap > 0, JamkkanError::BadCap);
        let proposal = &mut ctx.accounts.proposal;
        proposal.id = id;
        proposal.proposer = ctx.accounts.proposer.key();
        proposal.user_bps = user_bps;
        proposal.provider_bps = provider_bps;
        proposal.ops_bps = ops_bps;
        proposal.daily_cap = daily_cap;
        proposal.yes = [0, 0, 0];
        proposal.no = [0, 0, 0];
        proposal.executed = false;
        proposal.bump = ctx.bumps.proposal;
        Ok(())
    }

    pub fn vote(ctx: Context<Vote>, approve: bool) -> Result<()> {
        require!(!ctx.accounts.proposal.executed, JamkkanError::Executed);
        let group = ctx.accounts.member.group;
        require!(group < 3, JamkkanError::BadGroup);
        let proposal = &mut ctx.accounts.proposal;
        if approve {
            proposal.yes[group as usize] =
                proposal.yes[group as usize].checked_add(1).ok_or(JamkkanError::Overflow)?;
        } else {
            proposal.no[group as usize] =
                proposal.no[group as usize].checked_add(1).ok_or(JamkkanError::Overflow)?;
        }
        let record = &mut ctx.accounts.vote_record;
        record.proposal = proposal.key();
        record.voter = ctx.accounts.voter.key();
        record.approve = approve;
        record.bump = ctx.bumps.vote_record;
        Ok(())
    }

    /// 세 그룹이 각각 과반(찬성 * 2 > 인원)이면 Params 를 바꾼다.
    pub fn execute(ctx: Context<Execute>) -> Result<()> {
        let proposal = &mut ctx.accounts.proposal;
        require!(!proposal.executed, JamkkanError::Executed);
        for group in 0..3 {
            let members = ctx.accounts.registry.counts[group] as u32;
            require!(members > 0, JamkkanError::NotMajority);
            let yes = proposal.yes[group] as u32;
            require!(yes.saturating_mul(2) > members, JamkkanError::NotMajority);
        }
        let params = &mut ctx.accounts.params;
        params.user_bps = proposal.user_bps;
        params.provider_bps = proposal.provider_bps;
        params.ops_bps = proposal.ops_bps;
        params.daily_cap = proposal.daily_cap;
        proposal.executed = true;
        Ok(())
    }
}

fn set_member(member: &mut Account<Member>, group: u8, authority: Pubkey, bump: u8) {
    member.group = group;
    member.authority = authority;
    member.bump = bump;
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(init, payer = payer, space = 8 + Params::SIZE, seeds = [b"params"], bump)]
    pub params: Account<'info, Params>,
    #[account(init, payer = payer, space = 8 + Registry::SIZE, seeds = [b"registry"], bump)]
    pub registry: Account<'info, Registry>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(group: u8, founder: Pubkey)]
pub struct InitFounder<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(seeds = [b"params"], bump = params.bump)]
    pub params: Account<'info, Params>,
    #[account(mut, seeds = [b"registry"], bump = registry.bump)]
    pub registry: Account<'info, Registry>,
    #[account(
        init,
        payer = authority,
        space = 8 + Member::SIZE,
        seeds = [b"member", founder.as_ref()],
        bump
    )]
    pub member: Account<'info, Member>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SponsorMember<'info> {
    #[account(mut)]
    pub sponsor: Signer<'info>,
    #[account(seeds = [b"member", sponsor.key().as_ref()], bump = sponsor_member.bump)]
    pub sponsor_member: Account<'info, Member>,
    pub member_authority: Signer<'info>,
    #[account(
        init,
        payer = sponsor,
        space = 8 + Member::SIZE,
        seeds = [b"member", member_authority.key().as_ref()],
        bump
    )]
    pub member: Account<'info, Member>,
    #[account(mut, seeds = [b"registry"], bump = registry.bump)]
    pub registry: Account<'info, Registry>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateCampaign<'info> {
    #[account(mut)]
    pub advertiser: Signer<'info>,
    /// CHECK: create_account 로 이 명령에서 만들고 판별자를 기록한다. 시드는 맞아야 한다.
    #[account(
        mut,
        seeds = [b"campaign", advertiser.key().as_ref(), id.to_le_bytes().as_ref()],
        bump
    )]
    pub campaign: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(epoch: u64)]
pub struct PostEpoch<'info> {
    #[account(seeds = [b"params"], bump = params.bump)]
    pub params: Account<'info, Params>,
    #[account(mut)]
    pub settler: Signer<'info>,
    #[account(
        init,
        payer = settler,
        space = 8 + EpochRecord::SIZE,
        seeds = [b"epoch", epoch.to_le_bytes().as_ref()],
        bump
    )]
    pub epoch_record: Account<'info, EpochRecord>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(id: u64, amount: u64)]
pub struct Distribute<'info> {
    #[account(seeds = [b"params"], bump = params.bump)]
    pub params: Account<'info, Params>,
    #[account(mut)]
    pub settler: Signer<'info>,
    /// CHECK: 캠페인 시드 계산에만 쓴다. 서명은 필요 없다.
    pub advertiser: UncheckedAccount<'info>,
    /// CHECK: create_campaign 이 프로그램 소유로 만든 계정. 데이터가 있어 시드 검증은 id 를 인자로 받는다.
    #[account(
        mut,
        seeds = [b"campaign", advertiser.key().as_ref(), id.to_le_bytes().as_ref()],
        bump = campaign.bump,
    )]
    pub campaign: Account<'info, Campaign>,
    #[account(mut)]
    pub provider: SystemAccount<'info>,
    #[account(mut)]
    pub ops: SystemAccount<'info>,
}

#[derive(Accounts)]
#[instruction(epoch: u64, anon_hash: [u8; 32])]
pub struct Claim<'info> {
    pub claimer: Signer<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [b"epoch", epoch.to_le_bytes().as_ref()], bump = epoch_record.bump)]
    pub epoch_record: Account<'info, EpochRecord>,
    /// 시드 epoch + anon_hash. 이미 있으면 init 이 거절해서 재청구가 안 된다.
    #[account(
        init,
        payer = payer,
        space = 8 + ClaimRecord::SIZE,
        seeds = [b"claim", epoch.to_le_bytes().as_ref(), anon_hash.as_ref()],
        bump
    )]
    pub claim_record: Account<'info, ClaimRecord>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct Propose<'info> {
    #[account(mut)]
    pub proposer: Signer<'info>,
    #[account(seeds = [b"member", proposer.key().as_ref()], bump = member.bump)]
    pub member: Account<'info, Member>,
    #[account(
        init,
        payer = proposer,
        space = 8 + Proposal::SIZE,
        seeds = [b"proposal", id.to_le_bytes().as_ref()],
        bump
    )]
    pub proposal: Account<'info, Proposal>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Vote<'info> {
    #[account(mut)]
    pub voter: Signer<'info>,
    #[account(seeds = [b"member", voter.key().as_ref()], bump = member.bump)]
    pub member: Account<'info, Member>,
    #[account(mut, seeds = [b"proposal", proposal.id.to_le_bytes().as_ref()], bump = proposal.bump)]
    pub proposal: Account<'info, Proposal>,
    #[account(
        init,
        payer = voter,
        space = 8 + VoteRecord::SIZE,
        seeds = [b"vote", proposal.key().as_ref(), voter.key().as_ref()],
        bump
    )]
    pub vote_record: Account<'info, VoteRecord>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Execute<'info> {
    pub crank: Signer<'info>,
    #[account(mut, seeds = [b"params"], bump = params.bump)]
    pub params: Account<'info, Params>,
    #[account(seeds = [b"registry"], bump = registry.bump)]
    pub registry: Account<'info, Registry>,
    #[account(mut, seeds = [b"proposal", proposal.id.to_le_bytes().as_ref()], bump = proposal.bump)]
    pub proposal: Account<'info, Proposal>,
}

#[account]
pub struct Params {
    pub authority: Pubkey,
    pub settler: Pubkey,
    pub user_bps: u16,
    pub provider_bps: u16,
    pub ops_bps: u16,
    pub daily_cap: u32,
    pub bump: u8,
}
impl Params {
    pub const SIZE: usize = 32 + 32 + 2 + 2 + 2 + 4 + 1;
}

#[account]
pub struct Registry {
    pub counts: [u16; 3],
    pub founders: [Pubkey; 3],
    pub bump: u8,
}
impl Registry {
    pub const SIZE: usize = 2 * 3 + 32 * 3 + 1;
}

#[account]
pub struct Member {
    pub group: u8,
    pub authority: Pubkey,
    pub bump: u8,
}
impl Member {
    pub const SIZE: usize = 1 + 32 + 1;
}

#[account]
pub struct Campaign {
    pub advertiser: Pubkey,
    pub id: u64,
    pub budget: u64,
    pub cpm: u64,
    pub bond: u64,
    pub bump: u8,
}
impl Campaign {
    pub const SIZE: usize = 32 + 8 + 8 + 8 + 8 + 1;
}

#[account]
pub struct EpochRecord {
    pub epoch: u64,
    pub merkle_root: [u8; 32],
    pub user_total: u64,
    pub provider_total: u64,
    pub ops_total: u64,
    pub poster: Pubkey,
    pub bump: u8,
}
impl EpochRecord {
    pub const SIZE: usize = 8 + 32 + 8 + 8 + 8 + 32 + 1;
}

#[account]
pub struct ClaimRecord {
    pub epoch: u64,
    pub anon_hash: [u8; 32],
    pub amount: u64,
    pub claimer: Pubkey,
    pub bump: u8,
}
impl ClaimRecord {
    pub const SIZE: usize = 8 + 32 + 8 + 32 + 1;
}

#[account]
pub struct Proposal {
    pub id: u64,
    pub proposer: Pubkey,
    pub user_bps: u16,
    pub provider_bps: u16,
    pub ops_bps: u16,
    pub daily_cap: u32,
    pub yes: [u16; 3],
    pub no: [u16; 3],
    pub executed: bool,
    pub bump: u8,
}
impl Proposal {
    pub const SIZE: usize = 8 + 32 + 2 + 2 + 2 + 4 + 6 + 6 + 1 + 1;
}

#[account]
pub struct VoteRecord {
    pub proposal: Pubkey,
    pub voter: Pubkey,
    pub approve: bool,
    pub bump: u8,
}
impl VoteRecord {
    pub const SIZE: usize = 32 + 32 + 1 + 1;
}

#[error_code]
pub enum JamkkanError {
    #[msg("basis points must sum to 10000")]
    BadBps,
    #[msg("daily cap must be positive")]
    BadCap,
    #[msg("founders must be distinct")]
    SameFounder,
    #[msg("not the params authority")]
    NotAuthority,
    #[msg("founder already set")]
    FounderSet,
    #[msg("not the settler")]
    NotSettler,
    #[msg("group mismatch")]
    BadGroup,
    #[msg("already executed")]
    Executed,
    #[msg("each group needs a strict majority")]
    NotMajority,
    #[msg("merkle proof rejected")]
    BadProof,
    #[msg("epoch mismatch")]
    BadEpoch,
    #[msg("overflow")]
    Overflow,
    #[msg("empty deposit")]
    EmptyDeposit,
    #[msg("proof too long")]
    ProofTooLong,
    #[msg("campaign escrow balance too low")]
    InsufficientEscrow,
}
