/** One finished (or live) bet as indexed by the relayer from program events. Amounts are lamport strings. */
export interface BetHistoryEntry {
  position: string
  user?: string
  mode?: number
  direction?: number
  assetIndex?: number
  stake?: string
  multiplier?: string
  strike?: string
  lower?: string
  upper?: string
  openPrice?: string
  openedAt?: number
  expiry?: number
  status: 'OPEN' | 'WON' | 'LOST' | 'REFUNDED' | 'PENDING_REVEAL'
  payout?: string
  settleSig?: string
  settledAt?: number
  lucky?: { slot: string; tableIndex: number; strike: string; multiplier: string }
}
