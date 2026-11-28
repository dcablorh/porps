use anchor_lang::prelude::*;
use anchor_lang::solana_program::{program::invoke_signed, system_instruction};
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

use crate::{
    constants::*,
    error::SolgoError,
    events::*,
    state::*,
};

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct SettlePosition<'info> {
    /// CHECK: the original bettor (checked against position.user); receives any payout/refund.
    #[account(mut, constraint = user.key() == position.user @ SolgoError::Unauthorized)]
    pub user: UncheckedAccount<'info>,
    #[account(seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [POSITION_SEED, position.user.as_ref(), &nonce.to_le_bytes()],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,
    /// CHECK: validated as the treasury PDA by seeds.
    #[account(mut, seeds = [TREASURY_SEED], bump = config.treasury_bump)]
    pub treasury: SystemAccount<'info>,
    pub price_update: Account<'info, PriceUpdateV2>,
    pub system_program: Program<'info, System>,
}

pub fn handle_settle_position(ctx: Context<SettlePosition>, _nonce: u64) -> Result<()> {
    let config = &ctx.accounts.config;
    let position = &ctx.accounts.position;
    require!(position.status == STATUS_OPEN, SolgoError::AlreadySettled);

    let clock = Clock::get()?;
    let now = clock.unix_timestamp;
    require!(now >= position.expiry, SolgoError::NotYetExpired);

    let asset = config
        .assets
        .get(position.asset_index as usize)
        .ok_or(SolgoError::UnknownAsset)?;
    let price_update = &ctx.accounts.price_update;
    require!(
        price_update.price_message.feed_id == asset.feed_id,
        SolgoError::FeedMismatch
    );

    // Grace: if we cannot get a fresh-enough price within the grace window
    // after expiry, the position becomes refundable instead.
    let price =
        price_update.get_price_no_older_than(&clock, asset.max_staleness_secs, &asset.feed_id);
    if price.is_err() && now >= position.expiry + REFUND_GRACE_SECS {
        return refund(ctx.accounts);
    }
    let price = price?;
    // Settle only against a price published at or after expiry.
    require!(price.publish_time >= position.expiry, SolgoError::StalePrice);

    let won = match position.mode {
        MODE_UPDOWN => {
            if position.direction == 0 {
                price.price > position.strike
            } else {
                price.price < position.strike
            }
        }
        MODE_RANGE => price.price >= position.lower && price.price <= position.upper,
        _ => return err!(SolgoError::BadMode),
    };

    let position_key = ctx.accounts.position.key();
    if won {
        let gross = (position.stake as u128)
            .checked_mul(position.multiplier as u128)
            .ok_or(SolgoError::Overflow)?
            / 10_000;
        let fee = gross * config.fee_bps as u128 / 10_000;
        let payout = u64::try_from(gross - fee).map_err(|_| SolgoError::Overflow)?;
        payout_lamports(ctx.accounts, payout)?;
        let position = &mut ctx.accounts.position;
        position.status = STATUS_WON;
        position.payout = payout;
        emit!(PositionSettled { position: position_key, won: true, payout });
    } else {
        let position = &mut ctx.accounts.position;
        position.status = STATUS_LOST;
        position.payout = 0;
        emit!(PositionSettled { position: position_key, won: false, payout: 0 });
    }
    Ok(())
}

pub fn handle_refund_expired(ctx: Context<SettlePosition>, _nonce: u64) -> Result<()> {
    let position = &ctx.accounts.position;
    require!(position.status == STATUS_OPEN, SolgoError::AlreadySettled);
    let now = Clock::get()?.unix_timestamp;
    require!(now >= position.expiry + REFUND_GRACE_SECS, SolgoError::GraceNotOver);
    let config = &ctx.accounts.config;
    let asset = config
        .assets
        .get(position.asset_index as usize)
        .ok_or(SolgoError::UnknownAsset)?;
    // Only refundable if the oracle genuinely cannot serve a price.
    let price_ok = ctx
        .accounts
        .price_update
        .get_price_no_older_than(&Clock::get()?, asset.max_staleness_secs, &asset.feed_id)
        .is_ok();
    require!(!price_ok, SolgoError::OracleAlive);
    refund(ctx.accounts)
}

fn refund(accounts: &mut SettlePosition<'_>) -> Result<()> {
    let stake = accounts.position.stake;
    payout_lamports(accounts, stake)?;
    let position_key = accounts.position.key();
    let position = &mut accounts.position;
    position.status = STATUS_REFUNDED;
    position.payout = stake;
    emit!(PositionRefunded { position: position_key });
    Ok(())
}

fn payout_lamports(accounts: &SettlePosition<'_>, amount: u64) -> Result<()> {
    let bump = accounts.config.treasury_bump;
    let transfer = system_instruction::transfer(
        &accounts.treasury.key(),
        &accounts.user.key(),
        amount,
    );
    invoke_signed(
        &transfer,
        &[
            accounts.treasury.to_account_info(),
            accounts.user.to_account_info(),
            accounts.system_program.to_account_info(),
        ],
        &[&[TREASURY_SEED, &[bump]]],
    )?;
    Ok(())
}
