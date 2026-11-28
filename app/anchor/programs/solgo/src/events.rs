use anchor_lang::prelude::*;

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

#[event]
pub struct LuckyRevealed {
    pub position: Pubkey,
    pub slot: u64,
    pub table_index: u8,
    pub strike: i64,
    pub multiplier: u64,
}
