use anchor_lang::prelude::*;

use crate::{constants::*, error::SolgoError, events::*, state::*};

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    /// PDA vault holding stakes and paying winnings.
    #[account(seeds = [TREASURY_SEED], bump)]
    pub treasury: SystemAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize(ctx: Context<Initialize>, fee_bps: u64) -> Result<()> {
    require!(fee_bps <= 2_000, SolgoError::FeeTooHigh);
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
