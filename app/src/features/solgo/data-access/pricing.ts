/**
 * Bet math shared by the app and scripts. Mirrors the on-chain caps in
 * programs/solgo/src/constants.rs and open.rs (multipliers in 1e4 units).
 */
export const UPDOWN_MULTIPLIER = 19_000 // 1.90x, equals the on-chain cap
export const UPDOWN_STRIKE_OFFSET_BPS = 10n // strike 0.10% away from the live price

/** Range: p ~= 5.5 bps of win probability per bps of half-width, clamped to [8%, 90%]; 95% RTP. */
export function rangeMultiplier(halfWidthBps: number): number {
  const pBps = Math.min(9_000, Math.max(800, Math.floor((halfWidthBps * 11) / 2)))
  // Small safety margin so on-chain rounding / price drift never rejects the bet.
  return Math.floor((9_500 * 10_000) / pBps) - 50
}

export function upDownStrike(price: bigint, direction: 0 | 1): bigint {
  const offset = (price * UPDOWN_STRIKE_OFFSET_BPS) / 10_000n
  return direction === 0 ? price + offset : price - offset
}

export function rangeBounds(price: bigint, halfWidthBps: number): { lower: bigint; upper: bigint } {
  const half = (price * BigInt(halfWidthBps)) / 10_000n
  return { lower: price - half, upper: price + half }
}
