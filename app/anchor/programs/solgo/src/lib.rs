//! PIPS-style gamified price betting on Solana.
//!
//! Modes:
//!   0 = UpDown  — bet on direction vs a strike price
//!   1 = Range   — bet the price stays inside [lower, upper] until expiry
//!
//! Settlement is permissionless: anyone (our keeper) submits a fresh Pyth
//! price update after expiry. Payout = stake * multiplier / 10_000 (fee applied
//! to winnings). Stale oracle past a grace window → stake refund.

pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use error::*;
pub use events::*;
pub use instructions::*;
pub use state::*;

declare_id!("FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E");

#[program]
pub mod solgo {
    use super::*;

    /// One-time setup: config + treasury PDA.
    pub fn initialize(ctx: Context<Initialize>, fee_bps: u64) -> Result<()> {
        crate::instructions::initialize::handle_initialize(ctx, fee_bps)
    }

    /// Admin adds/updates a tradable asset (Pyth feed).
    pub fn upsert_asset(
        ctx: Context<AdminOnly>,
        feed_id_hex: String,
        pyth_feed_id: Pubkey,
        max_staleness_secs: u64,
        enabled: bool,
    ) -> Result<()> {
        crate::instructions::admin::handle_upsert_asset(ctx, feed_id_hex, pyth_feed_id, max_staleness_secs, enabled)
    }

    /// Admin tweaks stakes/fees/pause.
    pub fn update_config(
        ctx: Context<AdminOnly>,
        min_stake: Option<u64>,
        max_stake: Option<u64>,
        fee_bps: Option<u64>,
        paused: Option<bool>,
    ) -> Result<()> {
        crate::instructions::admin::handle_update_config(ctx, min_stake, max_stake, fee_bps, paused)
    }

    /// Open a bet. Stake moves into the treasury PDA immediately.
    #[allow(clippy::too_many_arguments)]
    pub fn open_position(
        ctx: Context<OpenPosition>,
        asset_index: u8,
        mode: u8,
        direction: u8,
        strike: i64,
        lower: i64,
        upper: i64,
        multiplier: u64,
        duration_secs: i64,
        stake: u64,
        nonce: u64,
    ) -> Result<()> {
        crate::instructions::open::handle_open_position(
            ctx, asset_index, mode, direction, strike, lower, upper, multiplier, duration_secs, stake, nonce,
        )
    }

    /// Permissionless settlement after expiry.
    pub fn settle_position(ctx: Context<SettlePosition>, nonce: u64) -> Result<()> {
        crate::instructions::settle::handle_settle_position(ctx, nonce)
    }

    /// Oracle was dead past the grace window → user gets the stake back.
    pub fn refund_expired(ctx: Context<SettlePosition>, nonce: u64) -> Result<()> {
        crate::instructions::settle::handle_refund_expired(ctx, nonce)
    }
}
