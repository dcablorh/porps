use anchor_lang::prelude::*;

use crate::constants::*;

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
    /// Reserved for future config (e.g. per-mode caps, sponsor/relayer key).
    pub reserved: [u8; 64],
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
    /// Mode-specific extension data for future position kinds (e.g. Lucky's
    /// randomness seed/commit, Moonshot's leverage); zeroed for UpDown/Range.
    pub ext: [u8; 32],
    pub reserved: [u8; 32],
}
