use anchor_lang::prelude::*;
use anchor_lang::solana_program::{program::invoke_signed, system_instruction};
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

use crate::{
    constants::*,
    error::SolgoError,
    events::*,
    instructions::open::check_price_account,
    state::*,
};

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct SettlePosition<'info> {
    /// CHECK: the original bettor (checked against position.user); receives any payout/refund
    /// and the position's rent when it is closed.
    #[account(mut, constraint = user.key() == position.user @ SolgoError::Unauthorized)]
    pub user: UncheckedAccount<'info>,
    #[account(seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    /// Closed on settle/refund; rent goes back to the player.
    #[account(
        mut,
        close = user,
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
    let position_key = position.key();
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;

    // Lucky that was never revealed: stake is forfeit once the reveal window closes.
    if position.mode == MODE_LUCKY && position.status == STATUS_PENDING_REVEAL {
        require!(
            now > position.opened_at + LUCKY_REVEAL_WINDOW_SECS,
            SolgoError::NotRevealed
        );
        emit!(PositionSettled { position: position_key, won: false, payout: 0 });
        return Ok(());
    }
    require!(position.status == STATUS_OPEN, SolgoError::AlreadySettled);

    let asset = config
        .assets
        .get(position.asset_index as usize)
        .ok_or(SolgoError::UnknownAsset)?;
    let price_update = &ctx.accounts.price_update;
    check_price_account(asset, price_update)?;

    // Grace: if we cannot get a fresh-enough price within the grace window
    // after expiry, the position becomes refundable instead.
    let price =
        price_update.get_price_no_older_than(&clock, asset.max_staleness_secs, &asset.feed_id);
    if price.is_err() && now >= position.expiry + REFUND_GRACE_SECS {
        return refund(ctx.accounts);
    }
    let price = price?;

    let payout: u64 = match position.mode {
        MODE_UPDOWN | MODE_LUCKY | MODE_RANGE => {
            require!(now >= position.expiry, SolgoError::NotYetExpired);
            // Settle only against a price published at or after expiry.
            require!(price.publish_time >= position.expiry, SolgoError::StalePrice);
            let won = match position.mode {
                MODE_RANGE => price.price >= position.lower && price.price <= position.upper,
                _ if position.direction == 0 => price.price > position.strike,
                _ => price.price < position.strike,
            };
            if won {
                let gross = (position.stake as u128)
                    .checked_mul(position.multiplier as u128)
                    .ok_or(SolgoError::Overflow)?
                    / 10_000;
                let fee = gross * config.fee_bps as u128 / 10_000;
                u64::try_from(gross - fee).map_err(|_| SolgoError::Overflow)?
            } else {
                0
            }
        }
        MODE_MOONSHOT => {
            let value = moonshot_value(position, price.price)?;
            let liquidated = value * 10_000 <= position.stake as u128 * MOONSHOT_LIQ_REMAINING_BPS as u128;
            // Before expiry only a liquidation may be settled (price must post-date the open).
            if now < position.expiry {
                require!(liquidated, SolgoError::NotYetExpired);
                require!(price.publish_time >= position.opened_at, SolgoError::StalePrice);
            } else {
                require!(price.publish_time >= position.expiry, SolgoError::StalePrice);
            }
            if liquidated {
                0
            } else {
                let profit = value.saturating_sub(position.stake as u128);
                let fee = profit * config.fee_bps as u128 / 10_000;
                u64::try_from(value - fee).map_err(|_| SolgoError::Overflow)?
            }
        }
        _ => return err!(SolgoError::BadMode),
    };

    // Never pay more than the treasury can spare (keeps it rent-exempt).
    let rent_min = Rent::get()?.minimum_balance(0);
    let payout = payout.min(ctx.accounts.treasury.lamports().saturating_sub(rent_min));
    if payout > 0 {
        payout_lamports(ctx.accounts, payout)?;
    }
    let position = &mut ctx.accounts.position;
    position.status = if payout > 0 { STATUS_WON } else { STATUS_LOST };
    position.payout = payout;
    emit!(PositionSettled { position: position_key, won: payout > 0, payout });
    Ok(())
}

/// Moonshot value in lamports: stake * (1 + leverage * signed_move), floored at 0
/// and capped at stake * multiplier (the per-leverage cap stored at open).
pub fn moonshot_value(position: &Position, price: i64) -> Result<u128> {
    let leverage = position.ext[EXT_LEVERAGE] as i128;
    let entry = position.strike as i128;
    require!(entry > 0, SolgoError::BadBounds);
    let mut move_bps = (price as i128 - entry) * 10_000 / entry;
    if position.direction == 1 {
        move_bps = -move_bps;
    }
    let value_bps = (10_000i128 + leverage * move_bps).max(0) as u128;
    let value_bps = value_bps.min(position.multiplier as u128);
    Ok(position.stake as u128 * value_bps / 10_000)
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
    check_price_account(asset, &ctx.accounts.price_update)?;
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
