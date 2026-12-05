// GENERATED from markets/keeper/src/config.ts by scripts/sync-keeper.sh. Edit the original.
import { PublicKey } from '@solana/web3.js'

/** Devnet only. The pm-AMM program has the same id on mainnet, so the mint and RPC below are what keep us on devnet. */
const env = (k: string) => (typeof process !== 'undefined' ? process.env[k] : undefined)
export const RPC_URL = env('RPC_URL') || 'https://api.devnet.solana.com'
if (/mainnet/i.test(RPC_URL)) throw new Error('Porps keeper is devnet only')

export const PM_AMM_PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y')
/** Devnet mock USDC (mUSDC), 6 decimals. */
export const MUSDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ')
export const FAUCET_URL = 'https://pm-amm-devnet.vercel.app/api/faucet'

/** Pyth SOL/USD push feed (PriceUpdateV2, sponsored, shard 0) on devnet, and its feed id. */
export const PYTH_SOL_USD_ACCOUNT = new PublicKey('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE')
export const PYTH_SOL_USD_FEED_ID = 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d'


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
