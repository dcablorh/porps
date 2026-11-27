//! PIPS-style gamified price betting on Solana.
//!
//! Modes:
//!   0 = UpDown  — bet on direction + magnitude vs a strike price
//!   1 = Range   — bet the price stays inside [lower, upper] until expiry
//!
//! Settlement is permissionless: anyone (our keeper) submits a fresh Pyth
//! price update after expiry. Payout = stake * multiplier / 10_000 (fee applied
//! to winnings). Stale oracle past a grace window → stake refund.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::system_instruction;
use anchor_lang::solana_program::system_program;
use pyth_solana_receiver_sdk::price_update::{get_feed_id_from_hex, PriceUpdateV2};

declare_id!("PipsSo1ana11111111111111111111111111111111");

pub const MAX_MULTIPLIER: u64 = 20_000; // 20.00x hard cap (multiplier in 1e4)
pub const MAX_DURATION_SECS: i64 = 3_600; // 1 hour hard cap
pub const REFUND_GRACE_SECS: i64 = 300; // oracle-dead grace before refunds
pub const MAX_ASSETS: usize = 8;

#[program]
pub mod pips {
    use super::*;

    /// One-time setup: config + treasury PDA.
    pub fn initialize(ctx: Context<Initialize>, fee_bps: u64) -> Result<()> {
        require!(fee_bps <= 2_000, PipsError::FeeTooHigh);
        let config = &mut ctx.accounts.config;
        config.admin = ctx.accounts.admin.key();
        config.treasury_bump = ctx.bumps.treasury;
        config.fee_bps = fee_bps;
        config.min_stake = 100_000; // 0.0001 SOL
        config.max_stake = 1_000_000_000; // 1 SOL
        config.max_multiplier = MAX_MULTIPLIER;
        config.paused = false;
        config.assets = Vec::new();
        emit!(Initialized { admin: config.admin, fee_bps });
        Ok(())
    }

    /// Admin adds/updates a tradable asset (Pyth feed).
    pub fn upsert_asset(
        ctx: Context<AdminOnly>,
        feed_id_hex: String,
        pyth_feed_id: Pubkey,
        max_staleness_secs: u64,
        enabled: bool,
    ) -> Result<()> {
        let feed_id = get_feed_id_from_hex(&feed_id_hex)?;
        let config = &mut ctx.accounts.config;
        if let Some(a) = config.assets.iter_mut().find(|a| a.feed_id == feed_id) {
            a.pyth_feed = pyth_feed_id;
            a.max_staleness_secs = max_staleness_secs;
            a.enabled = enabled;
        } else {
            require!(config.assets.len() < MAX_ASSETS, PipsError::TooManyAssets);
            config.assets.push(AssetConfig {
                feed_id,
                pyth_feed: pyth_feed_id,
                max_staleness_secs,
                enabled,
            });
        }
        Ok(())
    }

    /// Admin tweaks stakes/fees/pause.
    pub fn update_config(
        ctx: Context<AdminOnly>,
        min_stake: Option<u64>,
        max_stake: Option<u64>,
        fee_bps: Option<u64>,
        paused: Option<bool>,
    ) -> Result<()> {
        let config = &mut ctx.accounts.config;
        if let Some(v) = min_stake {
            config.min_stake = v;
        }
        if let Some(v) = max_stake {
            require!(v >= config.min_stake, PipsError::BadConfig);
            config.max_stake = v;
        }
        if let Some(v) = fee_bps {
            require!(v <= 2_000, PipsError::FeeTooHigh);
            config.fee_bps = v;
        }
        if let Some(v) = paused {
            config.paused = v;
        }
        Ok(())
    }

    /// Open a bet. Stake moves into the treasury PDA immediately.
    #[allow(clippy::too_many_arguments)]
    pub fn open_position(
        ctx: Context<OpenPosition>,
        asset_index: u8,
        mode: u8,           // 0 = UpDown, 1 = Range
        direction: u8,      // UpDown: 0 = up, 1 = down
        strike: i64,        // UpDown: threshold price (feed exponent)
        lower: i64,         // Range: lower bound
        upper: i64,         // Range: upper bound
        multiplier: u64,    // 1e4 = 1.00x
        duration_secs: i64,
        stake: u64,
        nonce: u64, // client-chosen, part of the position PDA seed
    ) -> Result<()> {
        let config = &ctx.accounts.config;
        require!(!config.paused, PipsError::Paused);
        require!(stake >= config.min_stake && stake <= config.max_stake, PipsError::BadStake);
        require!(duration_secs > 0 && duration_secs <= MAX_DURATION_SECS, PipsError::BadDuration);
        require!(multiplier >= 10_000 && multiplier <= config.max_multiplier, PipsError::BadMultiplier);

        let asset = config
            .assets
            .get(asset_index as usize)
            .ok_or(PipsError::UnknownAsset)?;
        require!(asset.enabled, PipsError::AssetDisabled);

        // The client must pass the price update for this feed at open time so
        // we can anchor the strike/bounds to the live price and record it.
        let clock = Clock::get()?;
        let price_update = &ctx.accounts.price_update;
        require_keys!(price_update.price_message.feed_id == asset.feed_id, PipsError::FeedMismatch);
        let price = price_update
            .get_price_no_older_than(&clock, asset.max_staleness_secs, &asset.feed_id)?;
        require!(price.conf as u128 * 10 <= price.price.unsigned_abs() as u128, PipsError::PriceTooVague);

        match mode {
            MODE_UPDOWN => {
                require!(direction <= 1, PipsError::BadDirection);
                require!(strike > 0, PipsError::BadBounds);
            }
            MODE_RANGE => {
                require!(lower > 0 && upper > lower, PipsError::BadBounds);
            }
            _ => return err!(PipsError::BadMode),
        }

        let now = clock.unix_timestamp;
        let position = &mut ctx.accounts.position;
        position.user = ctx.accounts.user.key();
        position.asset_index = asset_index;
        position.mode = mode;
        position.direction = direction;
        position.strike = strike;
        position.lower = lower;
        position.upper = upper;
        position.stake = stake;
        position.multiplier = multiplier;
        position.open_price = price.price;
        position.opened_at = now;
        position.expiry = now.checked_add(duration_secs).ok_or(PipsError::Overflow)?;
        position.status = STATUS_OPEN;
        position.payout = 0;
        position.bump = ctx.bumps.position;

        // stake -> treasury PDA
        let ix = system_instruction::transfer(
            &ctx.accounts.user.key(),
            &ctx.accounts.treasury.key(),
            stake,
        );
        anchor_lang::solana_program::program::invoke(
            &ix,
            &[
                ctx.accounts.user.to_account_info(),
                ctx.accounts.treasury.to_account_info(),
            ],
        )?;

        emit!(PositionOpened {
            user: position.user,
            position: position.key(),
            mode,
            stake,
            multiplier,
            expiry: position.expiry,
        });
        Ok(())
    }

    /// Permissionless settlement after expiry. Caller pays for the price
    /// update account (it can be closed afterwards to reclaim rent).
    pub fn settle_position(ctx: Context<SettlePosition>, nonce: u64) -> Result<()> {
        let config = &ctx.accounts.config;
        let position = &mut ctx.accounts.position;
        require!(position.status == STATUS_OPEN, PipsError::AlreadySettled);

        let clock = Clock::get()?;
        let now = clock.unix_timestamp;
        require!(now >= position.expiry, PipsError::NotYetExpired);

        let asset = config
            .assets
            .get(position.asset_index as usize)
            .ok_or(PipsError::UnknownAsset)?;
        let price_update = &ctx.accounts.price_update;
        require_keys!(price_update.price_message.feed_id == asset.feed_id, PipsError::FeedMismatch);

        // Grace: if we cannot get a fresh-enough price within the grace window
        // after expiry, the position becomes refundable instead.
        let price = price_update
            .get_price_no_older_than(&clock, asset.max_staleness_secs, &asset.feed_id);
        if price.is_err() && now >= position.expiry + REFUND_GRACE_SECS {
            return Self::refund(&ctx.accounts, position);
        }
        let price = price?;
        require!(price.publish_time >= position.expiry - asset.max_staleness_secs as i64, PipsError::StalePrice);

        let won = match position.mode {
            MODE_UPDOWN => {
                if position.direction == 0 {
                    price.price > position.strike
                } else {
                    price.price < position.strike
                }
            }
            MODE_RANGE => price.price >= position.lower && price.price <= position.upper,
            _ => return err!(PipsError::BadMode),
        };

        if won {
            let gross = (position.stake as u128)
                .checked_mul(position.multiplier as u128)
                .ok_or(PipsError::Overflow)?
                / 10_000;
            let fee = (gross * config.fee_bps as u128 / 10_000) as u64;
            let payout = (gross - fee as u128) as u64;
            position.status = STATUS_WON;
            position.payout = payout;
            Self::payout(ctx.accounts, position, payout)?;
            emit!(PositionSettled { position: position.key(), won: true, payout });
        } else {
            position.status = STATUS_LOST;
            position.payout = 0;
            emit!(PositionSettled { position: position.key(), won: false, payout: 0 });
        }
        Ok(())
    }

    /// Oracle was dead past the grace window → user gets the stake back.
    pub fn refund_expired(ctx: Context<SettlePosition>, nonce: u64) -> Result<()> {
        let position = &mut ctx.accounts.position;
        require!(position.status == STATUS_OPEN, PipsError::AlreadySettled);
        let now = Clock::get()?.unix_timestamp;
        require!(now >= position.expiry + REFUND_GRACE_SECS, PipsError::GraceNotOver);
        let config = &ctx.accounts.config;
        let asset = config
            .assets
            .get(position.asset_index as usize)
            .ok_or(PipsError::UnknownAsset)?;
        // Only refundable if the oracle genuinely cannot serve a price.
        let price_ok = ctx
            .accounts
            .price_update
            .get_price_no_older_than(&Clock::get()?, asset.max_staleness_secs, &asset.feed_id)
            .is_ok();
        require!(!price_ok, PipsError::OracleAlive);
        Self::refund(&ctx.accounts, position)
    }

    fn refund(accounts: &SettlePosition<'_, '_, '_, '_>, position: &mut Position) -> Result<()> {
        position.status = STATUS_REFUNDED;
        position.payout = position.stake;
        Self::payout(accounts, position, position.stake)?;
        emit!(PositionRefunded { position: position.key() });
        Ok(())
    }

    fn payout(
        accounts: &SettlePosition<'_, '_, '_, '_>,
        position: &Position,
        amount: u64,
    ) -> Result<()> {
        let bump = accounts.config.treasury_bump;
        let seeds = [b"treasury".as_ref(), &[bump]];
        let treasury_seeds = [&seeds[..]];
        let transfer = system_instruction::transfer(
            &accounts.treasury.key(),
            &accounts.user.key(),
            amount,
        );
        anchor_lang::solana_program::program::invoke_signed(
            &transfer,
            &[
                accounts.treasury.to_account_info(),
                accounts.user.to_account_info(),
                accounts.system_program.to_account_info(),
            ],
            &treasury_seeds,
        )?;
        Ok(())
    }
}

// ---- constants ----
pub const MODE_UPDOWN: u8 = 0;
pub const MODE_RANGE: u8 = 1;
pub const STATUS_OPEN: u8 = 0;
pub const STATUS_WON: u8 = 1;
pub const STATUS_LOST: u8 = 2;
pub const STATUS_REFUNDED: u8 = 3;

// ---- accounts ----

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    /// PDA vault holding stakes and paying winnings.
    #[account(seeds = [b"treasury"], bump)]
    pub treasury: SystemAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    #[account(mut, seeds = [b"config"], bump, constraint = config.admin == admin.key() @ PipsError::Unauthorized)]
    pub config: Account<'info, Config>,
    pub admin: Signer<'info>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = user,
        space = 8 + Position::INIT_SPACE,
        seeds = [b"position", user.key().as_ref(), &nonce.to_le_bytes()],
        bump
    )]
    pub position: Account<'info, Position>,
    /// CHECK: validated as the treasury PDA.
    #[account(mut, seeds = [b"treasury"], bump)]
    pub treasury: SystemAccount<'info>,
    pub price_update: Account<'info, PriceUpdateV2>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct SettlePosition<'info> {
    /// The original bettor; receives any payout/refund.
    #[account(mut, constraint = user.key() == position.user @ PipsError::Unauthorized)]
    pub user: AccountInfo<'info>,
    #[account(seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"position", position.user.as_ref(), &nonce.to_le_bytes()], bump = position.bump)]
    pub position: Account<'info, Position>,
    /// CHECK: validated as the treasury PDA.
    #[account(mut, seeds = [b"treasury"], bump = config.treasury_bump)]
    pub treasury: SystemAccount<'info>,
    pub price_update: Account<'info, PriceUpdateV2>,
    pub system_program: Program<'info, System>,
}

// helper alias removed — helpers take &SettlePosition directly

// ---- state ----

#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace)]
pub struct AssetConfig {
    pub feed_id: [u8; 32],
    pub pyth_feed: Pubkey,
    pub max_staleness_secs: u64,
    pub enabled: bool,
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub treasury_bump: u8,
    pub fee_bps: u64,
    pub min_stake: u64,
    pub max_stake: u64,
    pub max_multiplier: u64,
    pub paused: bool,
    #[max_len(MAX_ASSETS)]
    pub assets: Vec<AssetConfig>,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub user: Pubkey,
    pub asset_index: u8,
    pub mode: u8,
    pub direction: u8,
    pub strike: i64,
    pub lower: i64,
    pub upper: i64,
    pub stake: u64,
    pub multiplier: u64,
    pub open_price: i64,
    pub opened_at: i64,
    pub expiry: i64,
    pub status: u8,
    pub payout: u64,
    pub bump: u8,
}

// ---- events ----

#[event]
pub struct Initialized {
    pub admin: Pubkey,
    pub fee_bps: u64,
}

#[event]
pub struct PositionOpened {
    pub user: Pubkey,
    pub position: Pubkey,
    pub mode: u8,
    pub stake: u64,
    pub multiplier: u64,
    pub expiry: i64,
}

#[event]
pub struct PositionSettled {
    pub position: Pubkey,
    pub won: bool,
    pub payout: u64,
}

#[event]
pub struct PositionRefunded {
    pub position: Pubkey,
}

// ---- errors ----

#[error_code]
pub enum PipsError {
    #[msg("unauthorized")]
    Unauthorized,
    #[msg("platform is paused")]
    Paused,
    #[msg("stake outside allowed bounds")]
    BadStake,
    #[msg("duration outside allowed bounds")]
    BadDuration,
    #[msg("multiplier outside allowed bounds")]
    BadMultiplier,
    #[msg("unknown asset index")]
    UnknownAsset,
    #[msg("asset disabled")]
    AssetDisabled,
    #[msg("too many assets")]
    TooManyAssets,
    #[msg("bad mode")]
    BadMode,
    #[msg("bad direction")]
    BadDirection,
    #[msg("bad price bounds")]
    BadBounds,
    #[msg("price update is for a different feed")]
    FeedMismatch,
    #[msg("price confidence too wide")]
    PriceTooVague,
    #[msg("position already settled")]
    AlreadySettled,
    #[msg("position not yet expired")]
    NotYetExpired,
    #[msg("oracle still alive, no refund")]
    OracleAlive,
    #[msg("refund grace period not over")]
    GraceNotOver,
    #[msg("price too stale")]
    StalePrice,
    #[msg("fee too high")]
    FeeTooHigh,
    #[msg("bad config")]
    BadConfig,
    #[msg("overflow")]
    Overflow,
}
