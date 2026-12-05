//! Porps resolver: owns pm-AMM "SOL above strike" markets through a PDA authority and
//! settles them permissionlessly from a Pyth PriceUpdateV2 account. Multi-asset: the admin keeps
//! an allowlist of Pyth feeds (`FeedConfig` PDA per feed id); each market is pinned to one feed.
//!
//! - `add_feed` / `remove_feed` (admin): manage the feed allowlist.
//! - `create_market` (admin): requires an allowlisted feed, reads a fresh print of that feed for the strike, then CPIs pm-AMM
//!   `initialize_market` with the `authority` PDA as the market authority (signed via
//!   invoke_signed). pm-AMM stores that authority and has no instruction to change it.
//! - `resolve` (anyone): at/after `end_ts`, takes a Pyth PriceUpdateV2 whose publish_time is
//!   in [end_ts, end_ts + max_settle_delay], checks owner, full Wormhole verification, the
//!   market's stored feed id and its confidence cap, then CPIs pm-AMM `resolve_market` and writes an audit PDA.
//!   UP/YES wins when settle price >= strike.
use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::{invoke, invoke_signed},
};
use pyth_solana_receiver_sdk::price_update::{PriceUpdateV2, VerificationLevel};

declare_id!("7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s");

pub const PM_AMM_ID: Pubkey = pubkey!("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
pub const PYTH_RECEIVER_ID: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
pub const TOKEN_PROGRAM_ID: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
pub const ATA_PROGRAM_ID: Pubkey = pubkey!("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
pub const METADATA_PROGRAM_ID: Pubkey = pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
pub const RENT_SYSVAR_ID: Pubkey = pubkey!("SysvarRent111111111111111111111111111111111");

pub const CONFIG_SEED: &[u8] = b"config";
pub const AUTHORITY_SEED: &[u8] = b"authority";
pub const MARKET_SEED: &[u8] = b"pmkt";
pub const AUDIT_SEED: &[u8] = b"audit";
pub const FEED_SEED: &[u8] = b"feed";

/// pm-AMM instruction discriminators (from @pm-amm/sdk 0.2.0 IDL).
const IX_INITIALIZE_MARKET: [u8; 8] = [35, 35, 189, 193, 155, 48, 170, 203];
const IX_RESOLVE_MARKET: [u8; 8] = [155, 23, 80, 173, 46, 74, 23, 239];

pub const OUTCOME_UP: u8 = 0; // pm-AMM Side::Yes
pub const OUTCOME_DOWN: u8 = 1; // pm-AMM Side::No

#[program]
pub mod porps_resolver {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>, params: ConfigParams) -> Result<()> {
        params.validate()?;
        let c = &mut ctx.accounts.config;
        c.admin = ctx.accounts.admin.key();
        c.collateral_mint = ctx.accounts.collateral_mint.key();
        c.bump = ctx.bumps.config;
        c.authority_bump = ctx.bumps.authority;
        c.markets_created = 0;
        c.markets_resolved = 0;
        c.apply(&params);
        Ok(())
    }

    pub fn update_config(ctx: Context<AdminOnly>, params: ConfigParams, new_admin: Option<Pubkey>) -> Result<()> {
        params.validate()?;
        let c = &mut ctx.accounts.config;
        c.apply(&params);
        if let Some(a) = new_admin {
            c.admin = a;
        }
        Ok(())
    }

    /// Allowlist a Pyth feed (or update its symbol / confidence cap / price account).
    pub fn add_feed(ctx: Context<AddFeed>, feed_id: [u8; 32], symbol: String, max_conf_bps: u16, price_account: Pubkey) -> Result<()> {
        require!(max_conf_bps > 0 && max_conf_bps <= 1_000, PorpsError::BadConfig);
        require!(!symbol.is_empty() && symbol.len() <= 16, PorpsError::BadConfig);
        let f = &mut ctx.accounts.feed;
        f.feed_id = feed_id;
        let mut sym = [0u8; 16];
        sym[..symbol.len()].copy_from_slice(symbol.as_bytes());
        f.symbol = sym;
        f.max_conf_bps = max_conf_bps;
        f.price_account = price_account;
        f.bump = ctx.bumps.feed;
        emit!(FeedAdded { feed_id, max_conf_bps });
        Ok(())
    }

    /// Remove a feed from the allowlist (closes the PDA). Existing markets on it still resolve.
    pub fn remove_feed(ctx: Context<RemoveFeed>) -> Result<()> {
        emit!(FeedRemoved { feed_id: ctx.accounts.feed.feed_id });
        Ok(())
    }

    /// Create a pm-AMM market owned by the authority PDA. Strike = current price of an allowlisted feed.
    #[allow(clippy::too_many_arguments)]
    pub fn create_market(
        ctx: Context<CreateMarket>,
        market_id: u64,
        end_ts: i64,
        horizon_secs: u32,
        name: String,
        initial_price_bps: u16,
        authority_topup_to: u64,
    ) -> Result<()> {
        let cfg = &ctx.accounts.config;
        let now = Clock::get()?.unix_timestamp;
        // pm-AMM rejects end_ts - now == 300 (InvalidDuration), so require strictly greater.
        require!(end_ts - now > cfg.min_duration_secs as i64, PorpsError::DurationTooShort);

        let feed = &ctx.accounts.feed;
        let p = load_price(&ctx.accounts.price_update, &feed.feed_id, feed.max_conf_bps)?;
        require!(p.publish_time <= now + 5, PorpsError::PriceFromFuture);
        require!(now - p.publish_time <= cfg.max_open_age_secs as i64, PorpsError::PriceStale);

        // Top up the authority PDA so it can pay pm-AMM's account rent as `authority`.
        let auth_info = ctx.accounts.authority.to_account_info();
        let have = auth_info.lamports();
        if have < authority_topup_to {
            anchor_lang::system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.key(),
                    anchor_lang::system_program::Transfer {
                        from: ctx.accounts.admin.to_account_info(),
                        to: auth_info.clone(),
                    },
                ),
                authority_topup_to - have,
            )?;
        }

        let auth_seeds: &[&[u8]] = &[AUTHORITY_SEED, &[cfg.authority_bump]];
        let a = &ctx.accounts;

        // pm-AMM initialize_market(market_id u64, end_ts i64, name string, initial_price_bps u16)
        let mut data = IX_INITIALIZE_MARKET.to_vec();
        data.extend_from_slice(&market_id.to_le_bytes());
        data.extend_from_slice(&end_ts.to_le_bytes());
        data.extend_from_slice(&(name.len() as u32).to_le_bytes());
        data.extend_from_slice(name.as_bytes());
        data.extend_from_slice(&initial_price_bps.to_le_bytes());
        let ix = Instruction {
            program_id: PM_AMM_ID,
            accounts: vec![
                AccountMeta::new(a.authority.key(), true),
                AccountMeta::new(a.pm_market.key(), false),
                AccountMeta::new_readonly(a.collateral_mint.key(), false),
                AccountMeta::new(a.yes_mint.key(), false),
                AccountMeta::new(a.no_mint.key(), false),
                AccountMeta::new(a.vault.key(), false),
                AccountMeta::new(a.yes_metadata.key(), false),
                AccountMeta::new(a.no_metadata.key(), false),
                AccountMeta::new_readonly(METADATA_PROGRAM_ID, false),
                AccountMeta::new_readonly(anchor_lang::system_program::ID, false),
                AccountMeta::new_readonly(TOKEN_PROGRAM_ID, false),
                AccountMeta::new_readonly(RENT_SYSVAR_ID, false),
            ],
            data,
        };
        invoke_signed(
            &ix,
            &[
                a.authority.to_account_info(),
                a.pm_market.to_account_info(),
                a.collateral_mint.to_account_info(),
                a.yes_mint.to_account_info(),
                a.no_mint.to_account_info(),
                a.vault.to_account_info(),
                a.yes_metadata.to_account_info(),
                a.no_metadata.to_account_info(),
                a.token_metadata_program.to_account_info(),
                a.system_program.to_account_info(),
                a.token_program.to_account_info(),
                a.rent.to_account_info(),
                a.pm_amm_program.to_account_info(),
            ],
            &[auth_seeds],
        )?;

        // Creator-fee ATA (mUSDC owned by the authority PDA); swaps send 50% of the fee here.
        let ata_ix = Instruction {
            program_id: ATA_PROGRAM_ID,
            accounts: vec![
                AccountMeta::new(a.admin.key(), true),
                AccountMeta::new(a.creator_usdc.key(), false),
                AccountMeta::new_readonly(a.authority.key(), false),
                AccountMeta::new_readonly(a.collateral_mint.key(), false),
                AccountMeta::new_readonly(anchor_lang::system_program::ID, false),
                AccountMeta::new_readonly(TOKEN_PROGRAM_ID, false),
            ],
            data: vec![1], // CreateIdempotent
        };
        invoke(
            &ata_ix,
            &[
                a.admin.to_account_info(),
                a.creator_usdc.to_account_info(),
                a.authority.to_account_info(),
                a.collateral_mint.to_account_info(),
                a.system_program.to_account_info(),
                a.token_program.to_account_info(),
                a.associated_token_program.to_account_info(),
            ],
        )?;

        let m = &mut ctx.accounts.porps_market;
        m.pm_market = ctx.accounts.pm_market.key();
        m.market_id = market_id;
        m.horizon_secs = horizon_secs;
        m.start_ts = now;
        m.end_ts = end_ts;
        m.strike_price = p.price;
        m.strike_conf = p.conf;
        m.strike_expo = p.exponent;
        m.strike_publish_time = p.publish_time;
        m.feed_id = feed.feed_id;
        m.max_conf_bps = feed.max_conf_bps;
        m.resolved = false;
        m.bump = ctx.bumps.porps_market;
        ctx.accounts.config.markets_created += 1;

        emit!(MarketOpened {
            pm_market: m.pm_market,
            market_id,
            feed_id: m.feed_id,
            end_ts,
            strike_price: p.price,
            strike_expo: p.exponent,
            strike_publish_time: p.publish_time,
        });
        Ok(())
    }

    /// Permissionless settlement from a Pyth PriceUpdateV2 printed at/after expiry.
    pub fn resolve(ctx: Context<Resolve>) -> Result<()> {
        let cfg = &ctx.accounts.config;
        let m = &ctx.accounts.porps_market;
        let now = Clock::get()?.unix_timestamp;
        require!(!m.resolved, PorpsError::AlreadyResolved);
        require!(now >= m.end_ts, PorpsError::NotExpired);

        // Checked against the feed pinned on the market at creation, not the allowlist.
        let p = load_price(&ctx.accounts.price_update, &m.feed_id, m.max_conf_bps)?;
        require!(p.publish_time >= m.end_ts, PorpsError::PriceBeforeExpiry);
        require!(
            p.publish_time <= m.end_ts + cfg.max_settle_delay_secs as i64,
            PorpsError::PriceOutsideSettleWindow
        );

        let settle = rescale(p.price, p.exponent, m.strike_expo)?;
        let outcome = if settle >= m.strike_price { OUTCOME_UP } else { OUTCOME_DOWN };

        let auth_seeds: &[&[u8]] = &[AUTHORITY_SEED, &[cfg.authority_bump]];
        let mut data = IX_RESOLVE_MARKET.to_vec();
        data.push(outcome); // Side enum: 0 = Yes, 1 = No
        let ix = Instruction {
            program_id: PM_AMM_ID,
            accounts: vec![
                AccountMeta::new_readonly(ctx.accounts.authority.key(), true),
                AccountMeta::new(ctx.accounts.pm_market.key(), false),
            ],
            data,
        };
        invoke_signed(
            &ix,
            &[
                ctx.accounts.authority.to_account_info(),
                ctx.accounts.pm_market.to_account_info(),
                ctx.accounts.pm_amm_program.to_account_info(),
            ],
            &[auth_seeds],
        )?;

        let slot = Clock::get()?.slot;
        let audit = &mut ctx.accounts.audit;
        audit.pm_market = m.pm_market;
        audit.market_id = m.market_id;
        audit.strike_price = m.strike_price;
        audit.strike_expo = m.strike_expo;
        audit.price = p.price;
        audit.conf = p.conf;
        audit.expo = p.exponent;
        audit.publish_time = p.publish_time;
        audit.feed_id = p.feed_id;
        audit.price_update = ctx.accounts.price_update.key();
        audit.outcome = outcome;
        audit.resolver = ctx.accounts.resolver.key();
        audit.resolved_slot = slot;
        audit.resolved_ts = now;
        audit.bump = ctx.bumps.audit;

        ctx.accounts.porps_market.resolved = true;
        ctx.accounts.config.markets_resolved += 1;

        emit!(MarketResolved {
            pm_market: audit.pm_market,
            feed_id: p.feed_id,
            outcome,
            strike_price: audit.strike_price,
            price: p.price,
            conf: p.conf,
            expo: p.exponent,
            publish_time: p.publish_time,
            resolver: audit.resolver,
            slot,
        });
        Ok(())
    }

    /// Move creator-fee mUSDC out of the authority PDA's ATA.
    pub fn sweep_fees(ctx: Context<SweepFees>, amount: u64) -> Result<()> {
        let seeds: &[&[u8]] = &[AUTHORITY_SEED, &[ctx.accounts.config.authority_bump]];
        let mut data = vec![3u8];
        data.extend_from_slice(&amount.to_le_bytes());
        let ix = Instruction {
            program_id: TOKEN_PROGRAM_ID,
            accounts: vec![
                AccountMeta::new(ctx.accounts.from.key(), false),
                AccountMeta::new(ctx.accounts.to.key(), false),
                AccountMeta::new_readonly(ctx.accounts.authority.key(), true),
            ],
            data,
        };
        invoke_signed(
            &ix,
            &[
                ctx.accounts.from.to_account_info(),
                ctx.accounts.to.to_account_info(),
                ctx.accounts.authority.to_account_info(),
                ctx.accounts.token_program.to_account_info(),
            ],
            &[seeds],
        )?;
        Ok(())
    }

    /// Return spare SOL from the authority PDA to the admin.
    pub fn withdraw_sol(ctx: Context<WithdrawSol>, amount: u64) -> Result<()> {
        let seeds: &[&[u8]] = &[AUTHORITY_SEED, &[ctx.accounts.config.authority_bump]];
        anchor_lang::system_program::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.system_program.key(),
                anchor_lang::system_program::Transfer {
                    from: ctx.accounts.authority.to_account_info(),
                    to: ctx.accounts.admin.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )
    }
}

pub struct Print {
    pub feed_id: [u8; 32],
    pub price: i64,
    pub conf: u64,
    pub exponent: i32,
    pub publish_time: i64,
}

/// Owner = Pyth receiver, discriminator, Full verification, expected feed id, positive price, conf cap.
pub fn load_price(acc: &UncheckedAccount, feed_id: &[u8; 32], max_conf_bps: u16) -> Result<Print> {
    require_keys_eq!(*acc.owner, PYTH_RECEIVER_ID, PorpsError::BadPriceOwner);
    let data = acc.try_borrow_data()?;
    let pu = PriceUpdateV2::try_deserialize(&mut &data[..]).map_err(|_| error!(PorpsError::BadPriceAccount))?;
    require!(
        matches!(pu.verification_level, VerificationLevel::Full),
        PorpsError::PriceNotFullyVerified
    );
    let msg = pu.price_message;
    require!(msg.feed_id == *feed_id, PorpsError::WrongFeed);
    require!(msg.price > 0, PorpsError::NonPositivePrice);
    // conf / price <= max_conf_bps / 10_000
    require!(
        (msg.conf as u128) * 10_000 <= (msg.price as u128) * (max_conf_bps as u128),
        PorpsError::ConfidenceTooWide
    );
    Ok(Print {
        feed_id: msg.feed_id,
        price: msg.price,
        conf: msg.conf,
        exponent: msg.exponent,
        publish_time: msg.publish_time,
    })
}

/// Express `price * 10^from` in units of `10^to`.
pub fn rescale(price: i64, from: i32, to: i32) -> Result<i64> {
    if from == to {
        return Ok(price);
    }
    let diff = (from - to).unsigned_abs();
    require!(diff <= 18, PorpsError::ExponentMismatch);
    let f = 10i128.pow(diff);
    let v = if from > to { (price as i128) * f } else { (price as i128) / f };
    i64::try_from(v).map_err(|_| error!(PorpsError::ExponentMismatch))
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct ConfigParams {
    pub max_open_age_secs: u32,
    pub max_settle_delay_secs: u32,
    pub min_duration_secs: u32,
}

impl ConfigParams {
    fn validate(&self) -> Result<()> {
        require!(self.max_settle_delay_secs >= 1 && self.max_settle_delay_secs <= 3_600, PorpsError::BadConfig);
        require!(self.max_open_age_secs >= 1 && self.max_open_age_secs <= 3_600, PorpsError::BadConfig);
        require!(self.min_duration_secs >= 300, PorpsError::BadConfig);
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub collateral_mint: Pubkey,
    pub max_open_age_secs: u32,
    pub max_settle_delay_secs: u32,
    pub min_duration_secs: u32,
    pub markets_created: u64,
    pub markets_resolved: u64,
    pub authority_bump: u8,
    pub bump: u8,
}

impl Config {
    fn apply(&mut self, p: &ConfigParams) {
        self.max_open_age_secs = p.max_open_age_secs;
        self.max_settle_delay_secs = p.max_settle_delay_secs;
        self.min_duration_secs = p.min_duration_secs;
    }
}

#[account]
#[derive(InitSpace)]
pub struct PorpsMarket {
    pub pm_market: Pubkey,
    pub market_id: u64,
    pub horizon_secs: u32,
    pub start_ts: i64,
    pub end_ts: i64,
    pub strike_price: i64,
    pub strike_conf: u64,
    pub strike_expo: i32,
    pub strike_publish_time: i64,
    pub resolved: bool,
    pub bump: u8,
    /// Pyth feed this market settles on (copied from the allowlist at creation).
    pub feed_id: [u8; 32],
    pub max_conf_bps: u16,
}

#[account]
#[derive(InitSpace)]
pub struct FeedConfig {
    pub feed_id: [u8; 32],
    /// ASCII, zero-padded, e.g. "SOL/USD".
    pub symbol: [u8; 16],
    pub max_conf_bps: u16,
    /// Suggested PriceUpdateV2 account (sponsored push feed); informational, not enforced.
    pub price_account: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Audit {
    pub pm_market: Pubkey,
    pub market_id: u64,
    pub strike_price: i64,
    pub strike_expo: i32,
    pub price: i64,
    pub conf: u64,
    pub expo: i32,
    pub publish_time: i64,
    pub feed_id: [u8; 32],
    pub price_update: Pubkey,
    /// 0 = UP (pm-AMM YES), 1 = DOWN (pm-AMM NO)
    pub outcome: u8,
    pub resolver: Pubkey,
    pub resolved_slot: u64,
    pub resolved_ts: i64,
    pub bump: u8,
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    /// CHECK: PDA that becomes pm-AMM market authority; only seeds are checked.
    #[account(seeds = [AUTHORITY_SEED], bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: collateral mint stored in config (mUSDC on devnet).
    pub collateral_mint: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
#[instruction(feed_id: [u8; 32])]
pub struct AddFeed<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
    #[account(init_if_needed, payer = admin, space = 8 + FeedConfig::INIT_SPACE, seeds = [FEED_SEED, feed_id.as_ref()], bump)]
    pub feed: Account<'info, FeedConfig>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RemoveFeed<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
    #[account(mut, close = admin, seeds = [FEED_SEED, feed.feed_id.as_ref()], bump = feed.bump)]
    pub feed: Account<'info, FeedConfig>,
}

#[derive(Accounts)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin, has_one = collateral_mint)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [AUTHORITY_SEED], bump = config.authority_bump)]
    pub authority: SystemAccount<'info>,
    #[account(init, payer = admin, space = 8 + PorpsMarket::INIT_SPACE, seeds = [MARKET_SEED, pm_market.key().as_ref()], bump)]
    pub porps_market: Box<Account<'info, PorpsMarket>>,
    /// Allowlisted feed; a missing/closed PDA fails deserialisation (AccountNotInitialized).
    #[account(seeds = [FEED_SEED, feed.feed_id.as_ref()], bump = feed.bump)]
    pub feed: Box<Account<'info, FeedConfig>>,
    /// CHECK: validated in load_price (owner, discriminator, verification, feed id).
    pub price_update: UncheckedAccount<'info>,
    /// CHECK: pm-AMM market PDA; pm-AMM checks its seeds.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    /// CHECK: equals config.collateral_mint (has_one).
    pub collateral_mint: UncheckedAccount<'info>,
    /// CHECK: pm-AMM checks.
    #[account(mut)]
    pub yes_mint: UncheckedAccount<'info>,
    /// CHECK: pm-AMM checks.
    #[account(mut)]
    pub no_mint: UncheckedAccount<'info>,
    /// CHECK: pm-AMM checks.
    #[account(mut)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: Metaplex checks.
    #[account(mut)]
    pub yes_metadata: UncheckedAccount<'info>,
    /// CHECK: Metaplex checks.
    #[account(mut)]
    pub no_metadata: UncheckedAccount<'info>,
    /// CHECK: ATA program checks it is ATA(authority, collateral_mint).
    #[account(mut)]
    pub creator_usdc: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = METADATA_PROGRAM_ID)]
    pub token_metadata_program: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = TOKEN_PROGRAM_ID)]
    pub token_program: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = ATA_PROGRAM_ID)]
    pub associated_token_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: address checked.
    #[account(address = RENT_SYSVAR_ID)]
    pub rent: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = PM_AMM_ID)]
    pub pm_amm_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Resolve<'info> {
    #[account(mut)]
    pub resolver: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    /// CHECK: PDA signer for the pm-AMM CPI.
    #[account(seeds = [AUTHORITY_SEED], bump = config.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    #[account(mut, seeds = [MARKET_SEED, pm_market.key().as_ref()], bump = porps_market.bump, has_one = pm_market)]
    pub porps_market: Box<Account<'info, PorpsMarket>>,
    #[account(init, payer = resolver, space = 8 + Audit::INIT_SPACE, seeds = [AUDIT_SEED, pm_market.key().as_ref()], bump)]
    pub audit: Box<Account<'info, Audit>>,
    /// CHECK: pm-AMM market; bound to porps_market via has_one, pm-AMM checks authority.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    /// CHECK: validated in load_price.
    pub price_update: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = PM_AMM_ID)]
    pub pm_amm_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SweepFees<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
    /// CHECK: PDA signer.
    #[account(seeds = [AUTHORITY_SEED], bump = config.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: token program enforces that authority owns it.
    #[account(mut)]
    pub from: UncheckedAccount<'info>,
    /// CHECK: any token account of the same mint.
    #[account(mut)]
    pub to: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = TOKEN_PROGRAM_ID)]
    pub token_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct WithdrawSol<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [AUTHORITY_SEED], bump = config.authority_bump)]
    pub authority: SystemAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[event]
pub struct MarketOpened {
    pub pm_market: Pubkey,
    pub market_id: u64,
    pub feed_id: [u8; 32],
    pub end_ts: i64,
    pub strike_price: i64,
    pub strike_expo: i32,
    pub strike_publish_time: i64,
}

#[event]
pub struct MarketResolved {
    pub pm_market: Pubkey,
    pub feed_id: [u8; 32],
    pub outcome: u8,
    pub strike_price: i64,
    pub price: i64,
    pub conf: u64,
    pub expo: i32,
    pub publish_time: i64,
    pub resolver: Pubkey,
    pub slot: u64,
}

#[event]
pub struct FeedAdded {
    pub feed_id: [u8; 32],
    pub max_conf_bps: u16,
}

#[event]
pub struct FeedRemoved {
    pub feed_id: [u8; 32],
}

#[error_code]
pub enum PorpsError {
    #[msg("Market duration below minimum")]
    DurationTooShort,
    #[msg("Market has not reached end_ts")]
    NotExpired,
    #[msg("Market already resolved")]
    AlreadyResolved,
    #[msg("Price account is not owned by the Pyth receiver")]
    BadPriceOwner,
    #[msg("Not a PriceUpdateV2 account")]
    BadPriceAccount,
    #[msg("Price update is not fully Wormhole-verified")]
    PriceNotFullyVerified,
    #[msg("Wrong Pyth feed id")]
    WrongFeed,
    #[msg("Price must be positive")]
    NonPositivePrice,
    #[msg("Confidence interval too wide")]
    ConfidenceTooWide,
    #[msg("Price is too old")]
    PriceStale,
    #[msg("Price publish_time is in the future")]
    PriceFromFuture,
    #[msg("Price was published before market expiry")]
    PriceBeforeExpiry,
    #[msg("Price was published after the settle window")]
    PriceOutsideSettleWindow,
    #[msg("Exponent mismatch")]
    ExponentMismatch,
    #[msg("Bad config parameters")]
    BadConfig,
}
