import { describe, expect, it } from 'vitest'
import { dayStartMs, LossLimitReached, realizedLossLamports } from '../../../app/src/features/solgo/data-access/loss-limit-core'

const noon = Date.UTC(2026, 10, 28, 12, 0, 0)
const e = (status: 'WON' | 'LOST' | 'REFUNDED', stake: number, payout: number, settledAt: number) =>
  ({ position: 'p', status, stake: String(stake), payout: String(payout), settledAt }) as never

describe('daily loss limit maths', () => {
  it('day starts at 00:00 Accra (UTC)', () => {
    expect(dayStartMs(noon)).toBe(Date.UTC(2026, 10, 28))
  })
  it('sums net losses today, offsets wins, ignores refunds and yesterday', () => {
    const t = noon / 1000
    const entries = [
      e('LOST', 100, 0, t - 60),
      e('WON', 100, 190, t - 30), // +90
      e('LOST', 50, 0, t - 10),
      e('REFUNDED', 999, 999, t - 5),
      e('LOST', 1000, 0, t - 86_400), // yesterday
    ]
    expect(realizedLossLamports(entries, noon)).toBe(60n)
  })
  it('is zero when up on the day', () => {
    expect(realizedLossLamports([e('WON', 10, 50, noon / 1000)], noon)).toBe(0n)
  })
  it('error message is truthful', () => {
    expect(new LossLimitReached(1000, 1000).message).toMatch(/00:00 Accra/)
  })
})
