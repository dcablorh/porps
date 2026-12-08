import { PublicKey } from '@solana/web3.js'
import { NATIVE_MINT } from '@solana/spl-token'

/**
 * Porps trades in real devnet tokens: Circle devnet USDC, or native SOL (as wrapped SOL inside the pool).
 * pm-AMM accepts any SPL mint per market, so each market carries its own collateral.
 */
export type CollKey = 'usdc' | 'sol'
export interface Coll { key: CollKey | 'retired'; sym: string; mint: PublicKey; decimals: number; dp: number; stakes: number[]; faucet: string; faucetName: string }

export const USDC_MINT = new PublicKey((import.meta.env.VITE_USDC_MINT as string | undefined) || '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')

export const COLLS: Record<CollKey, Coll> = {
  usdc: { key: 'usdc', sym: 'USDC', mint: USDC_MINT, decimals: 6, dp: 2, stakes: [5, 10, 25, 50], faucet: 'https://faucet.circle.com/', faucetName: 'Circle USDC faucet' },
  sol: { key: 'sol', sym: 'SOL', mint: NATIVE_MINT, decimals: 9, dp: 3, stakes: [0.05, 0.1, 0.25, 0.5], faucet: 'https://faucet.solana.com/', faucetName: 'Solana devnet faucet' },
}
/** The retired mock USDC used by the first test rounds (5 to 7 Dec). Not tradable any more; kept so past trades on it still show. */
export const RETIRED_COLL: Coll = { key: 'retired', sym: 'mUSDC', mint: new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ'), decimals: 6, dp: 2, stakes: [5, 10, 25, 50], faucet: '', faucetName: '' }
export const collOf = (mint: PublicKey): Coll | null => Object.values(COLLS).find((c) => c.mint.equals(mint)) || (RETIRED_COLL.mint.equals(mint) ? RETIRED_COLL : null)
export const unit = (c: Coll) => 10 ** c.decimals
export const fmt = (c: Coll, v: number) => `${v.toLocaleString('en-US', { minimumFractionDigits: c.dp, maximumFractionDigits: c.dp })} ${c.sym}`

const PREF = 'porps-coll'
export const loadColl = (): CollKey => { try { return localStorage.getItem(PREF) === 'sol' ? 'sol' : 'usdc' } catch { return 'usdc' } }
export const saveColl = (k: CollKey) => { try { localStorage.setItem(PREF, k) } catch { /* private mode */ } }
