/// Mode and status enums as plain constants (stored as u8 for space).
pub const MODE_UPDOWN: u8 = 0;
pub const MODE_RANGE: u8 = 1;
pub const MODE_LUCKY: u8 = 2;
pub const MODE_MOONSHOT: u8 = 3;

pub const STATUS_OPEN: u8 = 0;
pub const STATUS_WON: u8 = 1;
pub const STATUS_LOST: u8 = 2;
pub const STATUS_REFUNDED: u8 = 3;
/// Lucky: committed, waiting for `reveal_lucky`.
pub const STATUS_PENDING_REVEAL: u8 = 4;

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

/// Moonshot: allowed leverage steps and the max payout multiplier (1e4) per step.
pub const MOONSHOT_LEVERAGE_STEPS: [u8; 4] = [2, 5, 10, 25];
pub const MOONSHOT_CAPS: [u64; 4] = [30_000, 40_000, 60_000, 100_000];
/// Liquidated (payout 0) once the remaining value is <= 10% of the stake.
pub const MOONSHOT_LIQ_REMAINING_BPS: u64 = 1_000;
/// Position.ext byte holding the Moonshot leverage.
pub const EXT_LEVERAGE: usize = 0;

/// Lucky: reveal must land within this many seconds of opening, else the stake is forfeit.
pub const LUCKY_REVEAL_WINDOW_SECS: i64 = 30;
pub const LUCKY_MIN_DURATION_SECS: i64 = 60;
/// Spin table, 16 equally likely slots: (strike offset against the player in bps, multiplier 1e4).
pub const LUCKY_TABLE: [(u64, u64); 16] = [
    (0, 18_000), (0, 18_000), (0, 18_000), (0, 18_000), (0, 18_000), (0, 18_000),
    (5, 22_000), (5, 22_000), (5, 22_000), (5, 22_000),
    (10, 28_000), (10, 28_000), (10, 28_000),
    (20, 40_000), (20, 40_000),
    (40, 80_000),
];
pub const LUCKY_MAX_MULTIPLIER: u64 = 80_000;
