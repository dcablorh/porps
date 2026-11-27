use anchor_lang::prelude::*;

#[error_code]
pub enum SolgoError {
    #[msg("unauthorized")]
    Unauthorized,
    #[msg("platform is paused")]
    Paused,
    #[msg("stake outside allowed bounds")]
    BadStake,
    #[msg("duration outside allowed bounds")]
    BadDuration,
    #[msg("multiplier outside allowed bounds")]
    BadMultiplier,
    #[msg("unknown asset index")]
    UnknownAsset,
    #[msg("asset disabled")]
    AssetDisabled,
    #[msg("too many assets")]
    TooManyAssets,
    #[msg("bad mode")]
    BadMode,
    #[msg("bad direction")]
    BadDirection,
    #[msg("bad price bounds")]
    BadBounds,
    #[msg("price update is for a different feed")]
    FeedMismatch,
    #[msg("price confidence too wide")]
    PriceTooVague,
    #[msg("position already settled")]
    AlreadySettled,
    #[msg("position not yet expired")]
    NotYetExpired,
    #[msg("oracle still alive, no refund")]
    OracleAlive,
    #[msg("refund grace period not over")]
    GraceNotOver,
    #[msg("price too stale")]
    StalePrice,
    #[msg("fee too high")]
    FeeTooHigh,
    #[msg("bad config")]
    BadConfig,
    #[msg("overflow")]
    Overflow,
}
