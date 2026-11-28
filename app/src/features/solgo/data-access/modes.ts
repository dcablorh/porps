/**
 * Pure helpers for the Lucky and Moonshot position kinds. They mirror the
 * on-chain constants in programs/solgo/src/constants.rs; keep them in sync.
 */
import { getAddressEncoder, getU64Encoder, type Address } from '@solana/kit'

export const MODE_LUCKY = 2
export const MODE_MOONSHOT = 3

// ── Moonshot ────────────────────────────────────────────────────────────────
/** Allowed leverage steps and their max payout multiplier (1e4 units). */
export const MOONSHOT_LEVERAGES = [2, 5, 10, 25] as const
export type MoonshotLeverage = (typeof MOONSHOT_LEVERAGES)[number]
export const MOONSHOT_CAPS: Record<MoonshotLeverage, number> = { 2: 30_000, 5: 40_000, 10: 60_000, 25: 100_000 }
/** Liquidated once the position is worth <= 10% of the stake. */
export const MOONSHOT_LIQ_REMAINING_BPS = 1_000

/**
 * Moonshot value (lamports, before fee) at `price`, mirroring settle.rs.
 * direction 0 = long, 1 = short. Prices in raw feed units.
 */
export function moonshotValue(p: {
  stake: bigint
  entry: bigint
  price: bigint
  leverage: MoonshotLeverage
  direction: 0 | 1
}): { value: bigint; liquidated: boolean } {
  let moveBps = ((p.price - p.entry) * 10_000n) / p.entry
  if (p.direction === 1) moveBps = -moveBps
  let valueBps = 10_000n + BigInt(p.leverage) * moveBps
  if (valueBps < 0n) valueBps = 0n
  const cap = BigInt(MOONSHOT_CAPS[p.leverage])
  if (valueBps > cap) valueBps = cap
  const value = (p.stake * valueBps) / 10_000n
  const liquidated = value * 10_000n <= p.stake * BigInt(MOONSHOT_LIQ_REMAINING_BPS)
  return { value: liquidated ? 0n : value, liquidated }
}

/** Price (raw feed units) at which a Moonshot position is liquidated. */
export function moonshotLiquidationPrice(entry: bigint, leverage: MoonshotLeverage, direction: 0 | 1): bigint {
  // value_bps = 10_000 + lev * move_bps <= 1_000  →  move_bps <= -9_000 / lev
  const moveBps = BigInt(Math.ceil((10_000 - MOONSHOT_LIQ_REMAINING_BPS) / leverage))
  const delta = (entry * moveBps) / 10_000n
  return direction === 0 ? entry - delta : entry + delta
}

// ── Lucky ───────────────────────────────────────────────────────────────────
export const LUCKY_REVEAL_WINDOW_SECS = 30
export const LUCKY_MIN_DURATION_SECS = 60
/** 16 equally likely outcomes: strike offset against the player (bps) and multiplier (1e4). */
export const LUCKY_TABLE: ReadonlyArray<{ offsetBps: number; multiplier: number }> = [
  ...Array(6).fill({ offsetBps: 0, multiplier: 18_000 }),
  ...Array(4).fill({ offsetBps: 5, multiplier: 22_000 }),
  ...Array(3).fill({ offsetBps: 10, multiplier: 28_000 }),
  ...Array(2).fill({ offsetBps: 20, multiplier: 40_000 }),
  { offsetBps: 40, multiplier: 80_000 },
]
export const LUCKY_MAX_MULTIPLIER = 80_000

/** 32 random bytes; keep it until `reveal_lucky` (lost secret = forfeited stake). */
export function createLuckySecret(): Uint8Array {
  const secret = new Uint8Array(32)
  globalThis.crypto.getRandomValues(secret)
  return secret
}

async function sha256(...parts: Uint8Array[]): Promise<Uint8Array> {
  const total = parts.reduce((n, p) => n + p.length, 0)
  const buf = new Uint8Array(total)
  let o = 0
  for (const p of parts) {
    buf.set(p, o)
    o += p.length
  }
  return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', buf))
}

/** commitment = sha256(secret || user || nonce_le), as checked by reveal_lucky. */
export async function luckyCommitment(secret: Uint8Array, user: Address, nonce: bigint): Promise<Uint8Array> {
  return sha256(secret, new Uint8Array(getAddressEncoder().encode(user)), new Uint8Array(getU64Encoder().encode(nonce)))
}

/** Predict the spin outcome for a given slot hash (same as the program). */
export async function luckyOutcome(secret: Uint8Array, slotHash: Uint8Array) {
  const seed = await sha256(secret, slotHash)
  const index = seed[0] & 0x0f
  return { index, ...LUCKY_TABLE[index] }
}
