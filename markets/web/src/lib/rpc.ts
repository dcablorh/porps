/**
 * Browser Solana RPC: prefer the same-origin /api/rpc proxy (Vercel edge rewrite to
 * devnet; avoids Safari/carrier failures talking to api.devnet.solana.com), then
 * fall back to the public devnet endpoint, with a short retry and backoff.
 */
const PROXY_PATH = '/api/rpc'
const PUBLIC = 'https://api.devnet.solana.com'

function envUrl() {
  const u = (import.meta as { env?: { VITE_RPC_URL?: string } }).env?.VITE_RPC_URL
  return u && /^https?:/i.test(u) && !/mainnet/i.test(u) ? u : undefined
}

/** Same-origin proxy as an absolute URL — @solana/web3.js rejects relative endpoints. */
function proxyUrl() {
  if (typeof window === 'undefined') return PUBLIC
  return `${window.location.origin}${PROXY_PATH}`
}

/** Endpoint the Connection is constructed with. The fetch wrapper may rewrite later hops. */
export const RPC_URL = envUrl() || proxyUrl()

const FALLBACKS = Array.from(new Set([RPC_URL, proxyUrl(), PUBLIC].filter(Boolean)))

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function rpcFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const orig = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  const urls = [orig, ...FALLBACKS.filter((u) => u !== orig)]
  let last: unknown = new Error('Could not reach Solana devnet')
  for (const url of urls) {
    // One retry on the current endpoint, then fall through to the next (proxy -> public).
    for (let i = 0; i < 2; i++) {
      try {
        const r = await fetch(url, { ...init, cache: 'no-store' })
        if (r.status === 429 || r.status >= 500) {
          last = new Error(`rpc ${r.status}`)
          await sleep(200 * 2 ** i)
          continue
        }
        return r
      } catch (e) {
        last = e
        await sleep(200 * 2 ** i)
      }
    }
  }
  throw last
}
