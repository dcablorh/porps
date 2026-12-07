import type { PorpsMarket } from './markets'
import { marketState } from './pm-amm-helpers'

/** The open round for each asset and horizon (soonest close first). */
export function liveRounds(markets: PorpsMarket[], now: number) {
  const seen = new Map<string, PorpsMarket>()
  for (const m of [...markets].sort((a, b) => a.endTs - b.endTs)) {
    if (m.account.resolved || m.endTs <= now || m.startTs > now) continue
    const k = `${m.asset.symbol}:${m.horizon}`
    if (!seen.has(k)) seen.set(k, m)
  }
  return [...seen.values()]
}

/** Pool value at the current price, in the market's collateral (USDC or SOL). */
export function poolValue(m: PorpsMarket, now: number) {
  const s = marketState(m.account, now)
  return (s.x * s.price + s.y * (1 - s.price)) / 10 ** m.coll.decimals
}

export const resolvedRounds = (markets: PorpsMarket[]) => markets.filter((m) => m.account.resolved).sort((a, b) => b.endTs - a.endTs)
export const awaitingRounds = (markets: PorpsMarket[], now: number) => markets.filter((m) => !m.account.resolved && m.endTs <= now)
