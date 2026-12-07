/**
 * Live Phoenix Eternal mainnet perps order book (SOL, BTC, ETH).
 * Labeled mainnet; not used to settle Porps rounds (those use Pyth on devnet).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'

const SYMBOLS = ['SOL', 'BTC', 'ETH'] as const
const SRC = 'https://perp-api.phoenix.trade/v1/view/orderbook/'

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 's-maxage=5, stale-while-revalidate=20')
  res.setHeader('Access-Control-Allow-Origin', '*')
  try {
    const books = await Promise.all(SYMBOLS.map(async (symbol) => {
      const r = await fetch(SRC + symbol, { headers: { accept: 'application/json' } })
      if (!r.ok) throw new Error(`${symbol} ${r.status}`)
      const j = await r.json() as { mid?: number; bids?: [number, number][]; asks?: [number, number][]; slot?: number }
      const bid = Number(j.bids?.[0]?.[0])
      const ask = Number(j.asks?.[0]?.[0])
      const mid = Number(j.mid ?? ((Number.isFinite(bid) && Number.isFinite(ask)) ? (bid + ask) / 2 : bid || ask))
      if (!Number.isFinite(mid)) throw new Error(`${symbol} has no mid`)
      const spread = Number.isFinite(bid) && Number.isFinite(ask) ? ask - bid : null
      const spreadBps = spread != null && mid ? (spread / mid) * 10_000 : null
      return {
        symbol, mid,
        bid: Number.isFinite(bid) ? bid : null,
        ask: Number.isFinite(ask) ? ask : null,
        spread, spreadBps,
        slot: typeof j.slot === 'number' ? j.slot : null,
      }
    }))
    res.json({
      venue: 'Phoenix Eternal',
      cluster: 'mainnet',
      source: 'https://perp-api.phoenix.trade',
      label: 'Live Phoenix mainnet perps book. Not a devnet price, and not used to settle Porps rounds (those use Pyth on devnet).',
      tradeUrl: 'https://www.phoenix.trade',
      updatedAt: Date.now(),
      books,
    })
  } catch (e) {
    res.status(502).json({ error: (e as Error).message || 'phoenix unavailable' })
  }
}
