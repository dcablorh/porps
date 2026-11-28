/// Mode and status enums as plain constants (stored as u8 for space).
pub const MODE_UPDOWN: u8 = 0;
pub const MODE_RANGE: u8 = 1;
// Reserved for upcoming position kinds (not yet accepted by open_position).
pub const MODE_LUCKY: u8 = 2;
pub const MODE_MOONSHOT: u8 = 3;

pub const STATUS_OPEN: u8 = 0;
pub const STATUS_WON: u8 = 1;
pub const STATUS_LOST: u8 = 2;
pub const STATUS_REFUNDED: u8 = 3;

/// 12.00x hard cap (multiplier stored in 1e4, so 10_000 = 1.00x).
pub const MAX_MULTIPLIER: u64 = 120_000;
/// 1 hour hard cap.
pub const MAX_DURATION_SECS: i64 = 3_600;
/// Oracle-dead grace before refunds are allowed.
pub const REFUND_GRACE_SECS: i64 = 300;
pub const MAX_ASSETS: usize = 8;

pub const CONFIG_SEED: &[u8] = b"config";
pub const TREASURY_SEED: &[u8] = b"treasury";
pub const POSITION_SEED: &[u8] = b"position";

/// UpDown: strike must be within 2% of the live price, multiplier <= 1.90x.
pub const MAX_STRIKE_OFFSET_BPS: u64 = 200;
pub const UPDOWN_MAX_MULTIPLIER: u64 = 19_000;
/// Range pricing: 95% return-to-player, win probability clamped to [8%, 90%] (max 11.875x).
pub const RANGE_RTP_BPS: u64 = 9_500;
pub const RANGE_MIN_P_BPS: u64 = 800;
pub const RANGE_MAX_P_BPS: u64 = 9_000;
