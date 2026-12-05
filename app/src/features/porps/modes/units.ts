/**
 * Display convention: 1 PLAY = 0.001 devnet SOL (1_000_000 lamports). Display only;
 * on-chain stakes and payouts stay in lamports.
 * (Same convention as data-access/play-units.ts on the keeper-ui branch; kept separate to avoid a merge clash.)
 */
export const LAMPORTS_PER_PLAY = 1_000_000

export const lamportsToPlay = (l: bigint | number) => Number(l) / LAMPORTS_PER_PLAY
export const playToLamports = (p: number) => BigInt(Math.round(p * LAMPORTS_PER_PLAY))

export function formatPlay(lamports: bigint | number, signed = false): string {
  const v = lamportsToPlay(lamports)
  const s = v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(v) ? 0 : 2 })
  return signed && v > 0 ? `+${s}` : s
}

/**
 * INDICATIVE only. PLAY credits and devnet SOL have no cash value. Set EXPO_PUBLIC_GHS_PER_PLAY to show
 * "≈ GH₵ x"; when unset the UI shows "≈ GH₵ —" (as in the mockups). No rate is hard-coded on purpose.
 */
export const GHS_PER_PLAY: number | null = (() => {
  const raw = process.env.EXPO_PUBLIC_GHS_PER_PLAY
  const n = raw ? Number(raw) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
})()

export function formatGhs(play: number): string {
  if (GHS_PER_PLAY === null) return '≈ GH₵ —'
  return `≈ GH₵ ${(play * GHS_PER_PLAY).toLocaleString('en-GH', { maximumFractionDigits: 2 })}`
}

export const GHS_NOTICE = '≈ GH₵ · INDICATIVE · PLAY CREDITS HAVE NO CASH VALUE'

/** Raw Pyth price (integer, exponent) → "142.37". */
export function formatUsd(price: bigint | number, exponent: number): string {
  return (Number(price) * 10 ** exponent).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
}

export function mmss(totalSecs: number): string {
  const s = Math.max(0, Math.ceil(totalSecs))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
