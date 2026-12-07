import fs from 'node:fs'
import path from 'node:path'
/** Load markets/keeper/.env if present, without overwriting real env. */
function loadDotEnv() {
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
/** Devnet mock USDC (mUSDC), 6 decimals. */
export const MUSDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ')
export const FAUCET_URL = 'https://pm-amm-devnet.vercel.app/api/faucet'
/** Existing drip wallet the keeper may claim into when the shared faucet cap lifts. Public key only; never a new wallet. */
const dripWallet = env('PORPS_DRIP_WALLET')
export const FAUCET_DRIP_WALLET = dripWallet === '' ? null : new PublicKey(dripWallet || '4wKZRwK99NZg9dvVnnVss5S4h6YmyLc3jQDjVELF4B7A')
/** Claim the builder's faucet allowance only when its mUSDC is below this. */
export const FAUCET_REFILL_BUILDER_BELOW = Number(env('FAUCET_REFILL_BUILDER_BELOW') || 600)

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
  /** Liquidity seeded per market, human mUSDC. */
  liquidity: number
}

/** Rolling windows. pm-AMM needs at least 300 s per market. */
export const HORIZONS: Horizon[] = [
  { label: '15m', secs: 15 * 60, liquidity: Number(env('LIQ_15M') || 100) },
  { label: '1h', secs: 60 * 60, liquidity: Number(env('LIQ_1H') || 200) },
].filter((h) => (env('HORIZONS') || '15m,1h').split(',').includes(h.label))

/** 15m markets only run while the builder holds at least this much devnet SOL (1h markets always run). */
export const ENABLE_15M_MIN_SOL = Number(env('ENABLE_15M_MIN_SOL') || 2)

export const MIN_DURATION_SECS = 300
/** A market is created only if its window still has at least this long to run. */
export const MIN_CREATE_REMAINING_SECS = Number(env('MIN_CREATE_REMAINING_SECS') || 600)
/** Wait this long after expiry for a Pyth print at or after expiry before resolving on the latest print. */
export const RESOLVE_GRACE_SECS = Number(env('RESOLVE_GRACE_SECS') || 600)
export const TICK_MS = Number(env('TICK_MS') || 15_000)
/** Stop creating markets below this SOL balance (each market costs about 0.04 SOL in rent). */
export const MIN_SOL_TO_CREATE = Number(env('MIN_SOL_TO_CREATE') || 0.06)
