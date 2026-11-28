/**
 * Bet math shared by the app and scripts. Mirrors the on-chain caps in
 * programs/solgo/src/constants.rs and open.rs (multipliers in 1e4 units).
 */
export const UPDOWN_MULTIPLIER = 19_000 // 1.90x, equals the on-chain cap
export const UPDOWN_STRIKE_OFFSET_BPS = 10n // strike 0.10% away from the live price

/**
 * Range: mirrors range_max_multiplier in open.rs. Expected move ~ sqrt(2 * secs) bps,
 * p ~= 0.8 * halfWidth / expectedMove clamped to [8%, 90%], 95% RTP. Tighter band or longer window pays more.
 */
export function rangeMultiplier(halfWidthBps: number, durationSecs: number): number {
  const expectedMoveBps = Math.max(1, Math.floor(Math.sqrt(durationSecs * 2)))
  const pBps = Math.min(9_000, Math.max(800, Math.floor((halfWidthBps * 8_000) / expectedMoveBps)))
  // Small safety margin so on-chain rounding / price drift never rejects the bet.
  return Math.max(10_000, Math.floor((9_500 * 10_000) / pBps) - 100)
}

export function upDownStrike(price: bigint, direction: 0 | 1): bigint {
  const offset = (price * UPDOWN_STRIKE_OFFSET_BPS) / 10_000n
  return direction === 0 ? price + offset : price - offset
}

export function rangeBounds(price: bigint, halfWidthBps: number): { lower: bigint; upper: bigint } {
  const half = (price * BigInt(halfWidthBps)) / 10_000n
  return { lower: price - half, upper: price + half }
}
