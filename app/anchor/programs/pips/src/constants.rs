/// Mode and status enums as plain constants (stored as u8 for space).
pub const MODE_UPDOWN: u8 = 0;
pub const MODE_RANGE: u8 = 1;

pub const STATUS_OPEN: u8 = 0;
pub const STATUS_WON: u8 = 1;
pub const STATUS_LOST: u8 = 2;
pub const STATUS_REFUNDED: u8 = 3;

/// 20.00x hard cap (multiplier stored in 1e4).
pub const MAX_MULTIPLIER: u64 = 20_000;
/// 1 hour hard cap.
pub const MAX_DURATION_SECS: i64 = 3_600;
/// Oracle-dead grace before refunds are allowed.
pub const REFUND_GRACE_SECS: i64 = 300;
pub const MAX_ASSETS: usize = 8;

pub const CONFIG_SEED: &[u8] = b"config";
pub const TREASURY_SEED: &[u8] = b"treasury";
pub const POSITION_SEED: &[u8] = b"position";
