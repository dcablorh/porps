/**
 * Backup same-origin Solana RPC relay (devnet only). The primary path is the /api/rpc edge rewrite;
 * the browser falls back here when that hop times out or fails (some mobile networks flake on it).
 * One call per request, bounded retries, no keys.
 */
const TARGET = process.env.RPC_URL || 'https://api.devnet.solana.com'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Req = { method?: string; body?: unknown }
type Res = { setHeader(k: string, v: string): void; status(n: number): { send(b: string): void; json(b: unknown): void } }

export default async function handler(req: Req, res: Res) {
  res.setHeader('cache-control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  if (/mainnet/i.test(TARGET)) return res.status(503).json({ error: 'devnet only' })
  const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {})
  try {
    const p = JSON.parse(body)
    if (!(Array.isArray(p) || (p && typeof p.method === 'string'))) return res.status(400).json({ error: 'JSON-RPC body required' })
  } catch { return res.status(400).json({ error: 'invalid JSON' }) }
  let last = 'upstream failed'
  for (let i = 0; i < 3; i++) {
    try {
      const ac = new AbortController()
      const t = setTimeout(() => ac.abort(), 15_000)
      const r = await fetch(TARGET, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: ac.signal })
      clearTimeout(t)
      const text = await r.text()
      if (r.status === 429 || r.status >= 500) { last = `upstream ${r.status}`; await sleep(250 * 2 ** i); continue }
      res.setHeader('content-type', 'application/json')
      return res.status(r.status).send(text)
    } catch (e) { last = (e as Error).name === 'AbortError' ? 'upstream timeout' : 'network error'; await sleep(250 * 2 ** i) }
  }
  return res.status(502).json({ error: last })
}
