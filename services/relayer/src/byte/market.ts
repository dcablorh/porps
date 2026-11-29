/**
 * Market data for the Byte game.
 *  - oracle: the Pyth SOL/USD push feed on devnet, read straight from the account the program settles against.
 *    It is the only price that decides a call. It updates roughly every 30 s on devnet.
 *  - reference: Coinbase SOL-USD (ticker + 1-minute candles), public and keyless. Context only, never settles anything.
 */
import type { Address } from '@solana/kit'
import { readPriceUpdate } from '../pyth'
import { rpc } from './rpc'

export const SOL_USD_PUSH_FEED = '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE' as Address

export interface OracleRead {
  price: bigint
  exponent: number
  publishTime: number
  usd: number
}
let oracleCache: { at: number; value: Promise<OracleRead> } | null = null
/** Cached for ~1.2 s: the feed only moves every ~30 s on devnet, and the public RPC rate-limits. */
export function readOracle(fresh = false): Promise<OracleRead> {
  if (!fresh && oracleCache && Date.now() - oracleCache.at < 1_200) return oracleCache.value
  const value = readOracleUncached()
  oracleCache = { at: Date.now(), value }
  value.catch(() => (oracleCache = null))
  return value
}
async function readOracleUncached(): Promise<OracleRead> {
  const p = await readPriceUpdate(rpc as never, SOL_USD_PUSH_FEED)
  if (!p) throw new Error('Pyth push feed not found')
  const usd = Number(p.price) * 10 ** p.exponent
  remember(p.publishTime, usd)
  return { price: p.price, exponent: p.exponent, publishTime: p.publishTime, usd }
}

/** Oracle prints seen by this instance (publishTime -> usd), for the spectator chart. */
const prints = new Map<number, number>()
function remember(t: number, usd: number) {
  if (prints.has(t)) return
  prints.set(t, usd)
  if (prints.size > 120) prints.delete(prints.keys().next().value as number)
}
export function oraclePrints(sinceSecs: number): { t: number; usd: number }[] {
  return [...prints.entries()].filter(([t]) => t >= sinceSecs).map(([t, usd]) => ({ t, usd })).sort((a, b) => a.t - b.t)
}

interface Reference {
  usd: number | null
  minuteCloses: { t: number; close: number }[]
}
let refCache: { at: number; value: Reference } | null = null
let candleCache: { at: number; value: { t: number; close: number }[] } | null = null

async function getJson(url: string, ms = 2500): Promise<unknown> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'solgo-byte/1.0' } })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return await r.json()
  } finally {
    clearTimeout(timer)
  }
}

export async function readReference(): Promise<Reference> {
  const now = Date.now()
  if (refCache && now - refCache.at < 2_000) return refCache.value
  const [ticker, candles] = await Promise.all([
    getJson('https://api.exchange.coinbase.com/products/SOL-USD/ticker').catch(() => null) as Promise<{ price?: string } | null>,
    candleCache && now - candleCache.at < 15_000
      ? Promise.resolve(candleCache.value)
      : (getJson('https://api.exchange.coinbase.com/products/SOL-USD/candles?granularity=60')
          .then((rows) => {
            const v = (rows as number[][]).slice(0, 15).map((r) => ({ t: r[0], close: r[4] })).reverse()
            candleCache = { at: now, value: v }
            return v
          })
          .catch(() => candleCache?.value ?? [])),
  ])
  const value = { usd: ticker?.price ? Number(ticker.price) : (refCache?.value.usd ?? null), minuteCloses: candles }
  refCache = { at: now, value }
  return value
}
