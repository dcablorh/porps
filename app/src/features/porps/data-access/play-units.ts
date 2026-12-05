/**
 * Display convention: 1 PLAY = 0.001 devnet SOL (1_000_000 lamports). Display only;
 * on-chain stakes and payouts stay in lamports.
 */
export const LAMPORTS_PER_PLAY = 1_000_000

export function lamportsToPlay(lamports: bigint | number): number {
  return Number(lamports) / LAMPORTS_PER_PLAY
}

export function playToLamports(play: number): bigint {
  return BigInt(Math.round(play * LAMPORTS_PER_PLAY))
}

export function formatPlay(lamports: bigint | number, { signed = false }: { signed?: boolean } = {}): string {
  const v = lamportsToPlay(lamports)
  const s = v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(v) ? 0 : 2 })
  return signed && v > 0 ? `+${s}` : s
}
