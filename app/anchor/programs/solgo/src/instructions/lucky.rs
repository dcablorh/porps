use anchor_lang::prelude::*;
use solana_sha256_hasher::hashv;

use crate::{constants::*, error::SolgoError, events::*, state::*};

pub const SLOT_HASHES_ID: Pubkey = pubkey!("SysvarS1otHashes111111111111111111111111111");

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct RevealLucky<'info> {
    /// Anyone holding the secret may reveal (the player or their keeper).
    pub revealer: Signer<'info>,
    #[account(
        mut,
        seeds = [POSITION_SEED, position.user.as_ref(), &nonce.to_le_bytes()],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,
    /// CHECK: address-checked SlotHashes sysvar, parsed manually (it is too big to deserialize).
    #[account(address = SLOT_HASHES_ID)]
    pub slot_hashes: UncheckedAccount<'info>,
}

/// commitment = sha256(secret || user || nonce_le)
pub fn lucky_commitment(secret: &[u8; 32], user: &Pubkey, nonce: u64) -> [u8; 32] {
    hashv(&[secret, user.as_ref(), &nonce.to_le_bytes()]).to_bytes()
}

pub fn handle_reveal_lucky(ctx: Context<RevealLucky>, nonce: u64, secret: [u8; 32]) -> Result<()> {
    let position = &mut ctx.accounts.position;
    require!(position.mode == MODE_LUCKY, SolgoError::WrongMode);
    require!(position.status == STATUS_PENDING_REVEAL, SolgoError::NotPendingReveal);
    let now = Clock::get()?.unix_timestamp;
    require!(
        now <= position.opened_at + LUCKY_REVEAL_WINDOW_SECS,
        SolgoError::RevealWindowOver
    );
    require!(
        lucky_commitment(&secret, &position.user, nonce) == position.ext,
        SolgoError::BadReveal
    );

    let mut commit_slot_bytes = [0u8; 8];
    commit_slot_bytes.copy_from_slice(&position.reserved[..8]);
    let commit_slot = u64::from_le_bytes(commit_slot_bytes);
    let (slot, slot_hash) = first_slot_hash_after(&ctx.accounts.slot_hashes, commit_slot)?;

    // The spin: secret (fixed at commit) mixed with a slot hash produced after the commit.
    let seed = hashv(&[&secret, &slot_hash]).to_bytes();
    let table_index = (seed[0] & 0x0f) as usize;
    let (offset_bps, multiplier) = LUCKY_TABLE[table_index];
    let offset = (position.open_price as i128 * offset_bps as i128 / 10_000) as i64;
    // The offset always works against the player.
    let strike = if position.direction == 0 {
        position.open_price + offset
    } else {
        position.open_price - offset
    };
    position.strike = strike;
    position.multiplier = multiplier;
    position.status = STATUS_OPEN;
    emit!(LuckyRevealed {
        position: position.key(),
        slot,
        table_index: table_index as u8,
        strike,
        multiplier,
    });
    Ok(())
}

/// SlotHashes layout: u64 count, then `count` x (u64 slot, [u8; 32] hash), newest first.
/// Returns the oldest entry whose slot is strictly greater than `after`.
fn first_slot_hash_after(account: &UncheckedAccount, after: u64) -> Result<(u64, [u8; 32])> {
    let data = account.try_borrow_data()?;
    require!(data.len() >= 8, SolgoError::RevealTooEarly);
    let count = u64::from_le_bytes(data[..8].try_into().unwrap()) as usize;
    let mut found: Option<(u64, [u8; 32])> = None;
    for i in 0..count {
        let off = 8 + i * 40;
        if off + 40 > data.len() {
            break;
        }
        let slot = u64::from_le_bytes(data[off..off + 8].try_into().unwrap());
        if slot <= after {
            break;
        }
        let mut hash = [0u8; 32];
        hash.copy_from_slice(&data[off + 8..off + 40]);
        found = Some((slot, hash));
    }
    found.ok_or_else(|| error!(SolgoError::RevealTooEarly))
}
