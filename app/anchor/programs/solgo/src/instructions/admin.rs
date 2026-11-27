use anchor_lang::prelude::*;
use pyth_solana_receiver_sdk::price_update::get_feed_id_from_hex;

use crate::constants::MAX_ASSETS;
use crate::error::SolgoError;
use crate::state::Config;

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    #[account(mut, seeds = [crate::constants::CONFIG_SEED], bump, constraint = config.admin == admin.key() @ SolgoError::Unauthorized)]
    pub config: Account<'info, Config>,
    pub admin: Signer<'info>,
}

pub fn handle_upsert_asset(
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
        require!(config.assets.len() < MAX_ASSETS, SolgoError::TooManyAssets);
        config.assets.push(crate::state::AssetConfig {
            feed_id,
            pyth_feed: pyth_feed_id,
            max_staleness_secs,
            enabled,
        });
    }
    Ok(())
}

pub fn handle_update_config(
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
        require!(v >= config.min_stake, SolgoError::BadConfig);
        config.max_stake = v;
    }
    if let Some(v) = fee_bps {
        require!(v <= 2_000, SolgoError::FeeTooHigh);
        config.fee_bps = v;
    }
    if let Some(v) = paused {
        config.paused = v;
    }
    Ok(())
}
