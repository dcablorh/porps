/** Reference price history for charts: Coinbase 1-minute candles (public, CORS). Pyth alone settles markets. */
const cache = new Map<string, { at: number; pts: [number, number][] }>()

export async function candles(product: string, from: number, to: number): Promise<[number, number][]> {
  const key = `${product}:${from}:${to}`
  const c = cache.get(key)
  const now = Date.now() / 1000
  if (c && (to < now - 120 || Date.now() - c.at < 30_000)) return c.pts
  const start = new Date(from * 1000).toISOString(), end = new Date(Math.min(to, now) * 1000).toISOString()
  const r = await fetch(`https://api.exchange.coinbase.com/products/${product}/candles?granularity=60&start=${start}&end=${end}`)
  if (!r.ok) return c?.pts || []
  const rows = (await r.json()) as number[][]
  const pts = rows.map((x) => [x[0], x[4]] as [number, number]).sort((a, b) => a[0] - b[0])
  cache.set(key, { at: Date.now(), pts })
  return pts
}
