// GENERATED from markets/keeper/src/config.ts by scripts/sync-keeper.sh. Edit the original.
import fs from 'node:fs'
import path from 'node:path'
/** Load markets/keeper/.env if present, without overwriting real env. */
function loadDotEnv() {
  // The serverless keeper runs as an ES module where __dirname does not exist; it gets real env vars from Vercel.
  if (typeof __dirname === 'undefined') return
  const p = path.join(__dirname, '..', '.env')
  if (!fs.existsSync(p)) return
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const s = line.trim()
    if (!s || s.startsWith('#')) continue
    const i = s.indexOf('=')
    if (i < 1) continue
    const k = s.slice(0, i).trim()
    let v = s.slice(i + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    if (process.env[k] === undefined) process.env[k] = v
  }
}
loadDotEnv()

import { PublicKey } from '@solana/web3.js'

/** Devnet only. The pm-AMM program has the same id on mainnet, so the mint and RPC below are what keep us on devnet. */
const env = (k: string) => (typeof process !== 'undefined' ? process.env[k] : undefined)
export const RPC_URL = env('RPC_URL') || 'https://api.devnet.solana.com'
if (/mainnet/i.test(RPC_URL)) throw new Error('Porps keeper is devnet only')

export const PM_AMM_PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y')
/** Retired devnet mock USDC. No new markets use it; it is only here so markets opened before the switch still settle. */
export const MUSDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ')
/** Circle devnet USDC (faucet.circle.com), 6 decimals. */
export const USDC_MINT = new PublicKey(env('PORPS_USDC_MINT') || '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')
/** Wrapped SOL (native mint), 9 decimals. */
export const WSOL_MINT = new PublicKey('So11111111111111111111111111111111111111112')

/**
 * Trading tokens. The builder wallet is the house vault: it seeds each market's liquidity (the pm-AMM LP),
 * winners are paid on chain from that market's vault, and losing stakes come back to the builder when the
 * keeper withdraws the liquidity. `idBase` keeps market ids apart per token (the market PDA is derived from the id).
 */
export interface Collateral { key: 'usdc' | 'sol'; sym: string; mint: PublicKey; decimals: number; idBase: number; liq: Record<string, number> }
export const ALL_COLLATERALS: Collateral[] = [
  // Per-round house liquidity. Short rounds run more often, so they get less; with all five timeframes,
  // three assets and both tokens the house has at most 30 rounds open, about 870 USDC and 0.57 SOL in pools.
  { key: 'usdc', sym: 'USDC', mint: USDC_MINT, decimals: 6, idBase: 2_000_000_000_000, liq: {
    '5m': Number(env('USDC_LIQ_5M') || 15), '15m': Number(env('USDC_LIQ_15M') || 25), '30m': Number(env('USDC_LIQ_30M') || 30),
    '45m': Number(env('USDC_LIQ_45M') || 35), '1h': Number(env('USDC_LIQ_1H') || 40) } },
  { key: 'sol', sym: 'SOL', mint: WSOL_MINT, decimals: 9, idBase: 3_000_000_000_000, liq: {
    '5m': Number(env('SOL_LIQ_5M') || 0.01), '15m': Number(env('SOL_LIQ_15M') || 0.02), '30m': Number(env('SOL_LIQ_30M') || 0.03),
    '45m': Number(env('SOL_LIQ_45M') || 0.03), '1h': Number(env('SOL_LIQ_1H') || 0.04) } },
]
export const COLLATERALS = ALL_COLLATERALS.filter((c) => (env('PORPS_COLLATERALS') || 'usdc,sol').split(',').includes(c.key))
/** SOL the builder always keeps for rent and fees, on top of any SOL it puts into SOL markets. */
export const SOL_FEE_RESERVE = Number(env('SOL_FEE_RESERVE') || 0.15)

export interface Asset {
  symbol: string
  /** Pyth price feed id (hex). */
  feedId: string
  /** Pyth sponsored push feed account (PriceUpdateV2, shard 0) on devnet. */
  account: PublicKey
  /** Decimals used for the strike and the settle price. */
  dp: number
}

/**
 * Assets with a fresh Pyth push feed on devnet (checked 5 Dec 2026: SOL ~30 s, BTC ~20 s, ETH ~100 s
 * between updates; BONK, WIF, JTO and JUP feeds were minutes to weeks stale, so they are not listed).
 * Set ASSETS=SOL,BTC to run a subset.
 */
export const ALL_ASSETS: Asset[] = [
  { symbol: 'SOL', feedId: 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d', account: new PublicKey('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE'), dp: 4 },
  { symbol: 'BTC', feedId: 'e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43', account: new PublicKey('4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo'), dp: 2 },
  { symbol: 'ETH', feedId: 'ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace', account: new PublicKey('42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC'), dp: 2 },
]
export const ASSETS = ALL_ASSETS.filter((a) => (env('ASSETS') || 'SOL,BTC,ETH').split(',').includes(a.symbol))
/** Do not open a market on a print older than this. */
export const MAX_OPEN_PRINT_AGE_SECS = Number(env('MAX_OPEN_PRINT_AGE_SECS') || 180)


export interface Horizon {
  label: string
  secs: number
}

/** Rolling windows. pm-AMM needs at least 300 s per market. */
export const HORIZONS: Horizon[] = [
  { label: '5m', secs: 5 * 60 },
  { label: '15m', secs: 15 * 60 },
  { label: '1h', secs: 60 * 60 },
].filter((h) => (env('HORIZONS') || '5m,15m,1h').split(',').includes(h.label))

/**
 * Short rounds (under an hour) run while the builder's spendable SOL (native SOL above SOL_FEE_RESERVE, plus
 * wrapped SOL it can unwrap) is at least this much. The old rule looked at native SOL only and required 2 SOL,
 * so wrapping SOL into SOL-market liquidity silently switched 15m rounds off.
 */
export const SHORT_ROUNDS_MIN_SOL = Number(env('SHORT_ROUNDS_MIN_SOL') || 0.3)
/** pm-AMM rejects a market whose end is less than 5 minutes after creation. */
export const PM_AMM_MIN_DURATION_SECS = 300
/** Short rounds are opened this long before their window starts, so a 5m round still has >= 5 minutes to its end. */
export const PREOPEN_LEAD_SECS = Number(env('PREOPEN_LEAD_SECS') || 90)

/**
 * Which rounds exist. 15m and 1h: SOL, BTC and ETH in both USDC and SOL. 5m: only the SOL coin, only in USDC.
 * 30m and 45m are no longer opened (older ones settle normally). Short rounds (5m, 15m) open only while someone
 * has visited the site in the last PRESENCE_WINDOW_SECS; 1h rounds always open.
 */
export function roundAllowed(horizon: string, asset: string, coll: string) {
  if (horizon === '5m') return asset === 'SOL' && coll === 'usdc'
  return horizon === '15m' || horizon === '1h'
}
/** A short round is replaced when the open one closes within this many seconds (trading halts 60 s before close). */
export const SHORT_HANDOFF_SECS = Number(env('SHORT_HANDOFF_SECS') || 90)
/** A visit in the last N seconds counts as "someone is using the site". */
export const PRESENCE_WINDOW_SECS = Number(env('PRESENCE_WINDOW_SECS') || 10 * 60)
/** Wallet whose memo transactions ("porps-presence v1") mark visits; written by /api/presence. Public address only. */
export const PRESENCE_WALLET = env('PRESENCE_WALLET') || '7eEYMWmesxi2XAoNLUcTgkN1sesS1Yw76Gi9GBDBDXKP'

export const MIN_DURATION_SECS = 300
/** A market is created only if its window still has at least this long to run. */
export const MIN_CREATE_REMAINING_SECS = Number(env('MIN_CREATE_REMAINING_SECS') || 600)
/** Wait this long after expiry for a Pyth print at or after expiry before resolving on the latest print. */
export const RESOLVE_GRACE_SECS = Number(env('RESOLVE_GRACE_SECS') || 600)
export const TICK_MS = Number(env('TICK_MS') || 15_000)
/** Stop creating markets below this SOL balance (each market costs about 0.04 SOL in rent). */
export const MIN_SOL_TO_CREATE = Number(env('MIN_SOL_TO_CREATE') || 0.06)
/** Unwrap returned wSOL back to native SOL when native SOL is below this (rent for new markets). */
export const WSOL_UNWRAP_TARGET_SOL = Number(env('WSOL_UNWRAP_TARGET_SOL') || 0.4)
/** wSOL kept in the builder for SOL-round liquidity when unwrapping (SOL 15m 0.02 x3 + 1h 0.04 x3 = 0.18). */
export const WSOL_KEEP_FOR_LIQUIDITY = Number(env('WSOL_KEEP_FOR_LIQUIDITY') || 0.2)
