/**
 * Same-origin Solana JSON-RPC proxy for the browser. Mobile Safari (and some
 * carriers) fail fetch() to api.devnet.solana.com with a generic "Load failed".
 * This function forwards to the server-side RPC_URL (devnet only) with retries.
 */
const TARGET = process.env.RPC_URL || 'https://api.devnet.solana.com'
const ATTEMPTS = 3

function sleep(ms: number) { return new Promise((r) => setTimeout(r, ms)) }

async function forward(body: string): Promise<{ status: number; text: string; typ: string }> {
  let last = 'rpc proxy failed'
  for (let i = 0; i < ATTEMPTS; i++) {
    try {
      const ac = new AbortController()
      const t = setTimeout(() => ac.abort(), 20_000)
      const r = await fetch(TARGET, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body,
        signal: ac.signal,
      })
      clearTimeout(t)
      const text = await r.text()
      const typ = r.headers.get('content-type') || 'application/json'
      if (r.status === 429 || r.status >= 500) {
        last = `upstream ${r.status}`
        await sleep(300 * 2 ** i)
        continue
      }
      return { status: r.status, text, typ }
    } catch (e) {
      last = (e as Error).name === 'AbortError' ? 'upstream timeout' : ((e as Error).message || 'network error')
      await sleep(300 * 2 ** i)
    }
  }
  throw new Error(last)
}

export default async function handler(req: { method?: string; body?: unknown }, res: { setHeader(k: string, v: string): void; status(n: number): { send(b: string): void; json(b: unknown): void } }) {
  res.setHeader('cache-control', 'no-store')
  if (req.method === 'OPTIONS') { res.status(204).send(''); return }
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return }
  if (/mainnet/i.test(TARGET)) { res.status(503).json({ error: 'devnet only' }); return }
  const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {})
  try {
    const parsed = JSON.parse(body)
    const ok = parsed && (Array.isArray(parsed) || (typeof parsed === 'object' && typeof parsed.method === 'string'))
    if (!ok) { res.status(400).json({ error: 'JSON-RPC body required' }); return }
  } catch { res.status(400).json({ error: 'invalid JSON' }); return }
  try {
    const out = await forward(body)
    res.setHeader('content-type', out.typ)
    res.status(out.status).send(out.text)
  } catch (e) {
    res.status(502).json({ error: 'Could not reach Solana devnet. Try again in a moment.' })
  }
}
