use anchor_lang::prelude::*;
use anchor_lang::solana_program::{program::invoke, system_instruction};
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

use crate::{
    constants::*,
    error::SolgoError,
    events::*,
    state::*,
};

#[derive(Accounts)]
#[instruction(
    asset_index: u8,
    mode: u8,
    direction: u8,
    strike: i64,
    lower: i64,
    upper: i64,
    multiplier: u64,
    duration_secs: i64,
    stake: u64,
    nonce: u64
)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = user,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, user.key().as_ref(), &nonce.to_le_bytes()],
        bump
    )]
    pub position: Account<'info, Position>,
    /// CHECK: validated as the treasury PDA by seeds.
    #[account(mut, seeds = [TREASURY_SEED], bump)]
    pub treasury: SystemAccount<'info>,
    pub price_update: Account<'info, PriceUpdateV2>,
    pub system_program: Program<'info, System>,
}

#[allow(clippy::too_many_arguments)]
pub fn handle_open_position(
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
    _nonce: u64,
) -> Result<()> {
    let config = &ctx.accounts.config;
    require!(!config.paused, SolgoError::Paused);
    require!(stake >= config.min_stake && stake <= config.max_stake, SolgoError::BadStake);
    require!(duration_secs > 0 && duration_secs <= MAX_DURATION_SECS, SolgoError::BadDuration);
    require!(
        multiplier >= 10_000 && multiplier <= config.max_multiplier,
        SolgoError::BadMultiplier
    );

    let asset = config
        .assets
        .get(asset_index as usize)
        .ok_or(SolgoError::UnknownAsset)?;
    require!(asset.enabled, SolgoError::AssetDisabled);

    // The client passes a fresh price update for this feed at open time so we
    // can anchor the strike/bounds to the live price and record it.
    let clock = Clock::get()?;
    let price_update = &ctx.accounts.price_update;
    require!(
        price_update.price_message.feed_id == asset.feed_id,
        SolgoError::FeedMismatch
    );
    let price =
        price_update.get_price_no_older_than(&clock, asset.max_staleness_secs, &asset.feed_id)?;
    // Reject updates whose confidence interval is >10% of the price.
    require!(
        price.conf as u128 * 10 <= price.price.unsigned_abs() as u128,
        SolgoError::PriceTooVague
    );

    match mode {
        MODE_UPDOWN => {
            require!(direction <= 1, SolgoError::BadDirection);
            require!(strike > 0, SolgoError::BadBounds);
        }
        MODE_RANGE => {
            require!(lower > 0 && upper > lower, SolgoError::BadBounds);
        }
        _ => return err!(SolgoError::BadMode),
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
    position.expiry = now.checked_add(duration_secs).ok_or(SolgoError::Overflow)?;
    position.status = STATUS_OPEN;
    position.payout = 0;
    position.bump = ctx.bumps.position;

    // stake -> treasury PDA
    let ix = system_instruction::transfer(
        &ctx.accounts.user.key(),
        &ctx.accounts.treasury.key(),
        stake,
    );
    invoke(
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
