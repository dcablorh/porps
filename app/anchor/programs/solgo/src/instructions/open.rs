use anchor_lang::prelude::*;
use anchor_lang::solana_program::{program::invoke, system_instruction};
use pyth_solana_receiver_sdk::price_update::{Price, PriceUpdateV2};

use crate::{
    constants::*,
    error::SolgoError,
    events::*,
    state::*,
};

// ───────────────────────────── accounts ─────────────────────────────
// One accounts struct per open instruction because `#[instruction(..)]` must
// list the handler args in order up to `nonce` (used in the position seeds).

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

#[derive(Accounts)]
#[instruction(asset_index: u8, direction: u8, leverage: u8, duration_secs: i64, stake: u64, nonce: u64)]
pub struct OpenMoonshot<'info> {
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

#[derive(Accounts)]
#[instruction(asset_index: u8, direction: u8, commitment: [u8; 32], duration_secs: i64, stake: u64, nonce: u64)]
pub struct OpenLucky<'info> {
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

// ───────────────────────────── handlers ─────────────────────────────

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
    let a = &ctx.accounts;
    let config = &a.config;
    check_common(config, stake, duration_secs)?;
    require!(
        multiplier >= 10_000 && multiplier <= config.max_multiplier,
        SolgoError::BadMultiplier
    );
    let clock = Clock::get()?;
    let price = live_price(config, asset_index, &a.price_update, &clock)?;

    // Bounds must be consistent with the live price and the multiplier must be
    // within the on-chain pricing cap, so no bet is a guaranteed win.
    let open_price = price.price;
    match mode {
        MODE_UPDOWN => {
            require!(direction <= 1, SolgoError::BadDirection);
            require!(strike > 0, SolgoError::BadBounds);
            // UP needs strike >= price, DOWN needs strike <= price, and the
            // threshold may not sit more than MAX_STRIKE_OFFSET_BPS away.
            if direction == 0 {
                require!(strike >= open_price, SolgoError::BadBounds);
            } else {
                require!(strike <= open_price, SolgoError::BadBounds);
            }
            let offset_bps = bps_of(strike.abs_diff(open_price), open_price)?;
            require!(offset_bps <= MAX_STRIKE_OFFSET_BPS, SolgoError::BadBounds);
            require!(multiplier <= UPDOWN_MAX_MULTIPLIER, SolgoError::BadMultiplier);
        }
        MODE_RANGE => {
            require!(lower > 0 && upper > lower, SolgoError::BadBounds);
            require!(lower <= open_price && open_price <= upper, SolgoError::BadBounds);
            let half_width_bps = bps_of(upper.abs_diff(lower) / 2, open_price)?;
            require!(
                multiplier <= range_max_multiplier(half_width_bps, duration_secs as u64),
                SolgoError::BadMultiplier
            );
        }
        // Lucky and Moonshot have their own open instructions.
        _ => return err!(SolgoError::BadMode),
    }

    let ctx_accounts = ctx.accounts;
    ensure_treasury_covers(&ctx_accounts.treasury, stake, multiplier)?;
    let position = &mut ctx_accounts.position;
    fill_position(
        position,
        ctx_accounts.user.key(),
        asset_index,
        mode,
        direction,
        strike,
        lower,
        upper,
        stake,
        multiplier,
        open_price,
        clock.unix_timestamp,
        duration_secs,
        STATUS_OPEN,
        [0u8; 32],
        ctx.bumps.position,
    )?;
    transfer_stake(&ctx_accounts.user, &ctx_accounts.treasury, stake)?;
    emit_opened(position, mode, stake, multiplier);
    Ok(())
}

/// Moonshot: leveraged long/short. Entry = live price. At settlement
/// payout = stake * (1 + leverage * signed_move), capped per leverage step and
/// zero once the position has lost >= (100% - MOONSHOT_LIQ_REMAINING_BPS).
pub fn handle_open_moonshot(
    ctx: Context<OpenMoonshot>,
    asset_index: u8,
    direction: u8,
    leverage: u8,
    duration_secs: i64,
    stake: u64,
    _nonce: u64,
) -> Result<()> {
    let a = &ctx.accounts;
    let config = &a.config;
    check_common(config, stake, duration_secs)?;
    require!(direction <= 1, SolgoError::BadDirection);
    let cap = moonshot_cap(leverage).ok_or(SolgoError::BadLeverage)?;
    let clock = Clock::get()?;
    let price = live_price(config, asset_index, &a.price_update, &clock)?;

    let ctx_accounts = ctx.accounts;
    ensure_treasury_covers(&ctx_accounts.treasury, stake, cap)?;
    let mut ext = [0u8; 32];
    ext[EXT_LEVERAGE] = leverage;
    let position = &mut ctx_accounts.position;
    fill_position(
        position,
        ctx_accounts.user.key(),
        asset_index,
        MODE_MOONSHOT,
        direction,
        price.price, // strike = entry price
        0,
        0,
        stake,
        cap, // multiplier = max payout cap for this leverage step
        price.price,
        clock.unix_timestamp,
        duration_secs,
        STATUS_OPEN,
        ext,
        ctx.bumps.position,
    )?;
    transfer_stake(&ctx_accounts.user, &ctx_accounts.treasury, stake)?;
    emit_opened(position, MODE_MOONSHOT, stake, cap);
    Ok(())
}

/// Lucky: the player commits `sha256(secret || user || nonce_le)` and picks a
/// direction. `reveal_lucky` later derives the strike offset and multiplier from
/// the secret and a SlotHashes entry the player could not know at commit time.
pub fn handle_open_lucky(
    ctx: Context<OpenLucky>,
    asset_index: u8,
    direction: u8,
    commitment: [u8; 32],
    duration_secs: i64,
    stake: u64,
    _nonce: u64,
) -> Result<()> {
    let a = &ctx.accounts;
    let config = &a.config;
    check_common(config, stake, duration_secs)?;
    require!(duration_secs >= LUCKY_MIN_DURATION_SECS, SolgoError::BadDuration);
    require!(direction <= 1, SolgoError::BadDirection);
    let clock = Clock::get()?;
    let price = live_price(config, asset_index, &a.price_update, &clock)?;

    let ctx_accounts = ctx.accounts;
    ensure_treasury_covers(&ctx_accounts.treasury, stake, LUCKY_MAX_MULTIPLIER)?;
    let mut ext = [0u8; 32];
    ext.copy_from_slice(&commitment);
    let position = &mut ctx_accounts.position;
    fill_position(
        position,
        ctx_accounts.user.key(),
        asset_index,
        MODE_LUCKY,
        direction,
        0, // strike set at reveal
        0,
        0,
        stake,
        0, // multiplier set at reveal
        price.price,
        clock.unix_timestamp,
        duration_secs,
        STATUS_PENDING_REVEAL,
        ext,
        ctx.bumps.position,
    )?;
    // Commit slot lives in the reserved bytes (first 8, little-endian).
    position.reserved[..8].copy_from_slice(&clock.slot.to_le_bytes());
    transfer_stake(&ctx_accounts.user, &ctx_accounts.treasury, stake)?;
    emit_opened(position, MODE_LUCKY, stake, LUCKY_MAX_MULTIPLIER);
    Ok(())
}

// ───────────────────────────── helpers ─────────────────────────────

fn check_common(config: &Config, stake: u64, duration_secs: i64) -> Result<()> {
    require!(!config.paused, SolgoError::Paused);
    require!(stake >= config.min_stake && stake <= config.max_stake, SolgoError::BadStake);
    require!(duration_secs > 0 && duration_secs <= MAX_DURATION_SECS, SolgoError::BadDuration);
    Ok(())
}

/// Validates the asset and the Pyth update (feed id, optional account pin,
/// staleness, confidence) and returns the live price.
pub fn live_price(
    config: &Config,
    asset_index: u8,
    price_update: &Account<PriceUpdateV2>,
    clock: &Clock,
) -> Result<Price> {
    let asset = config
        .assets
        .get(asset_index as usize)
        .ok_or(SolgoError::UnknownAsset)?;
    require!(asset.enabled, SolgoError::AssetDisabled);
    check_price_account(asset, price_update)?;
    let price = price_update.get_price_no_older_than(clock, asset.max_staleness_secs, &asset.feed_id)?;
    // Reject updates whose confidence interval is >10% of the price.
    require!(
        price.conf as u128 * 10 <= price.price.unsigned_abs() as u128,
        SolgoError::PriceTooVague
    );
    require!(price.price > 0, SolgoError::BadBounds);
    Ok(price)
}

/// Feed id must match; if the admin pinned a price account (non-default
/// `pyth_feed`), the update must be exactly that account (the Pyth push feed).
pub fn check_price_account(asset: &AssetConfig, price_update: &Account<PriceUpdateV2>) -> Result<()> {
    require!(
        price_update.price_message.feed_id == asset.feed_id,
        SolgoError::FeedMismatch
    );
    if asset.pyth_feed != Pubkey::default() {
        require_keys_eq!(price_update.key(), asset.pyth_feed, SolgoError::PriceAccountMismatch);
    }
    Ok(())
}

/// The treasury (after receiving the stake) must be able to pay this
/// position's maximum payout while staying rent-exempt.
fn ensure_treasury_covers(treasury: &SystemAccount, stake: u64, max_multiplier: u64) -> Result<()> {
    let max_payout = (stake as u128 * max_multiplier as u128 / 10_000) as u64;
    let rent_min = Rent::get()?.minimum_balance(0);
    let available = treasury
        .lamports()
        .saturating_add(stake)
        .saturating_sub(rent_min);
    require!(available >= max_payout, SolgoError::TreasuryTooSmall);
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn fill_position(
    position: &mut Account<Position>,
    user: Pubkey,
    asset_index: u8,
    mode: u8,
    direction: u8,
    strike: i64,
    lower: i64,
    upper: i64,
    stake: u64,
    multiplier: u64,
    open_price: i64,
    now: i64,
    duration_secs: i64,
    status: u8,
    ext: [u8; 32],
    bump: u8,
) -> Result<()> {
    position.user = user;
    position.asset_index = asset_index;
    position.mode = mode;
    position.direction = direction;
    position.strike = strike;
    position.lower = lower;
    position.upper = upper;
    position.stake = stake;
    position.multiplier = multiplier;
    position.open_price = open_price;
    position.opened_at = now;
    position.expiry = now.checked_add(duration_secs).ok_or(SolgoError::Overflow)?;
    position.status = status;
    position.payout = 0;
    position.bump = bump;
    position.ext = ext;
    Ok(())
}

fn transfer_stake<'info>(user: &Signer<'info>, treasury: &SystemAccount<'info>, stake: u64) -> Result<()> {
    let ix = system_instruction::transfer(&user.key(), &treasury.key(), stake);
    invoke(&ix, &[user.to_account_info(), treasury.to_account_info()])?;
    Ok(())
}

fn emit_opened(position: &Account<Position>, mode: u8, stake: u64, multiplier: u64) {
    emit!(PositionOpened {
        user: position.user,
        position: position.key(),
        mode,
        stake,
        multiplier,
        expiry: position.expiry,
    });
}

/// `part` as basis points of `whole` (whole > 0).
pub fn bps_of(part: u64, whole: i64) -> Result<u64> {
    let v = (part as u128)
        .checked_mul(10_000)
        .ok_or(SolgoError::Overflow)?
        / whole.unsigned_abs() as u128;
    u64::try_from(v).map_err(|_| error!(SolgoError::Overflow))
}

/// Range pricing cap. Expected move over the window is approximated as
/// sqrt(2 * duration_secs) bps (~80% annualised vol); win probability
/// p ~= 0.8 * half_width / expected_move, clamped to [8%, 90%];
/// max multiplier = RTP / p, in 1e4 units. Tighter band or longer window pays more.
pub fn range_max_multiplier(half_width_bps: u64, duration_secs: u64) -> u64 {
    let expected_move_bps = isqrt(duration_secs.saturating_mul(2)).max(1);
    let p_bps = (half_width_bps.saturating_mul(8_000) / expected_move_bps)
        .clamp(RANGE_MIN_P_BPS, RANGE_MAX_P_BPS);
    RANGE_RTP_BPS * 10_000 / p_bps
}

/// Max payout multiplier (1e4) for an allowed Moonshot leverage step.
pub fn moonshot_cap(leverage: u8) -> Option<u64> {
    MOONSHOT_LEVERAGE_STEPS
        .iter()
        .position(|&l| l == leverage)
        .map(|i| MOONSHOT_CAPS[i])
}

fn isqrt(n: u64) -> u64 {
    if n < 2 {
        return n;
    }
    let mut x = n;
    let mut y = (x + 1) / 2;
    while y < x {
        x = y;
        y = (x + n / x) / 2;
    }
    x
}
