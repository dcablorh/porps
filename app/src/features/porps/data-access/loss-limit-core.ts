/** Pure loss-limit maths (no React / chain imports so it can be unit-tested in node). */
import type { BetHistoryEntry } from './bet-history-types'

export const DAY_MS = 24 * 60 * 60 * 1000
/** 00:00 Accra (UTC) at or before `nowMs`. */
export const dayStartMs = (nowMs: number) => Math.floor(nowMs / DAY_MS) * DAY_MS

export class LossLimitReached extends Error {
  constructor(
    public readonly usedPlay: number,
    public readonly limitPlay: number,
  ) {
    super(`Daily loss limit reached (${usedPlay} of ${limitPlay} PLAY). Games unlock at 00:00 Accra.`)
    this.name = 'LossLimitReached'
  }
}

/** Net lamports lost today from settled history (never negative; refunds and wins offset). */
export function realizedLossLamports(entries: BetHistoryEntry[], nowMs: number): bigint {
  const start = dayStartMs(nowMs) / 1000
  let net = 0n
  for (const e of entries) {
    if ((e.settledAt ?? 0) < start || e.status === 'REFUNDED') continue
    net += BigInt(e.payout ?? '0') - BigInt(e.stake ?? '0')
  }
  return net < 0n ? -net : 0n
}
