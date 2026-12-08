/**
 * The player's own trade history, read from chain: every buy, sell and claim the burner signed,
 * with the USDC or SOL paid or received and the shares moved. Cached per signature in this browser.
 */
import type { Connection, ParsedTransactionWithMeta, PublicKey } from '@solana/web3.js'
import { COLLS, RETIRED_COLL } from './collateral'

export interface UserEvent { sig: string; ts: number; mint: string; usdc: number; shares: number; c?: string }
const KEY = 'porps-history-v3'
const COLL_MINTS = [...Object.values(COLLS), RETIRED_COLL].map((c) => c.mint.toBase58())

function parse(sig: string, tx: ParsedTransactionWithMeta | null, owner: string): UserEvent[] {
  if (!tx?.meta || tx.meta.err) return []
  const pre = tx.meta.preTokenBalances || [], post = tx.meta.postTokenBalances || []
  const bal = (arr: typeof pre, mint: string) => arr.filter((x) => x.owner === owner && x.mint === mint).reduce((s, x) => s + Number(x.uiTokenAmount.uiAmount || 0), 0)
  const mints = new Set([...pre, ...post].filter((x) => x.owner === owner && !COLL_MINTS.includes(x.mint)).map((x) => x.mint))
  // Collateral moved in this tx (USDC, or wrapped SOL; native SOL legs are wrapped and unwrapped around the swap).
  let usdc = 0
  let c: string | undefined
  for (const m of COLL_MINTS) { const d = bal(post, m) - bal(pre, m); if (d) { usdc += d; c = m } }
  if (!usdc && tx.meta.preBalances && tx.meta.postBalances) {
    // Raw JSON-RPC responses carry pubkey as a string; web3.js returns a PublicKey.
    const i = tx.transaction.message.accountKeys.findIndex((k) => { const pk = k.pubkey as unknown; return (typeof pk === 'string' ? pk : (pk as PublicKey).toBase58()) === owner })
    if (i >= 0) usdc = (tx.meta.postBalances[i] - tx.meta.preBalances[i] + (i === 0 ? tx.meta.fee : 0)) / 1e9
  }
  const out: UserEvent[] = []
  for (const mint of mints) {
    const shares = bal(post, mint) - bal(pre, mint)
    if (Math.abs(shares) > 1e-9) out.push({ sig, ts: tx.blockTime || 0, mint, usdc, shares, c })
  }
  return out
}

type SigInfo = { signature: string; err: unknown }
type RpcResp = { id: number; result?: ParsedTransactionWithMeta | null; error?: { message?: string } }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Same-origin RPC hops first (proxy, backup relay), then public devnet. */
function rpcUrls(conn: Connection): string[] {
  const o = typeof window !== 'undefined' ? window.location.origin : ''
  return Array.from(new Set([o && `${o}/api/rpcx`, o && `${o}/api/rpc`, conn.rpcEndpoint, 'https://api.devnet.solana.com'].filter(Boolean) as string[]))
}

/**
 * Parsed transactions for many signatures, as one JSON-RPC batch per chunk. Public devnet often answers a batch with
 * HTTP 200 and a per-item "Too many requests" error (or HTTP 429), so failed items are retried with backoff, rotating
 * through the RPC hops. Whatever could not be read is simply left for the next refresh.
 */
async function fetchParsedBatched(conn: Connection, sigs: string[], budgetMs = 45_000): Promise<Map<string, ParsedTransactionWithMeta>> {
  const urls = rpcUrls(conn)
  const got = new Map<string, ParsedTransactionWithMeta>()
  let pending = [...sigs]
  const started = Date.now()
  for (let round = 0; pending.length && round < 8 && Date.now() - started < budgetMs; round++) {
    const url = urls[round % urls.length]
    const failed: string[] = []
    for (let i = 0; i < pending.length; i += 5) {
      const chunk = pending.slice(i, i + 5)
      const body = chunk.map((sig, id) => ({ jsonrpc: '2.0', id, method: 'getTransaction', params: [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }] }))
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' })
        const j = (await r.json().catch(() => null)) as RpcResp[] | RpcResp | null
        if (!r.ok || !Array.isArray(j)) { failed.push(...chunk); continue }
        const byId = new Map(j.map((x) => [x.id, x]))
        chunk.forEach((sig, id) => {
          const x = byId.get(id)
          if (x?.result) got.set(sig, x.result)
          else if (x && !x.error && x.result === null) got.set(sig, null as unknown as ParsedTransactionWithMeta) // not found: skip for good
          else failed.push(sig)
        })
      } catch { failed.push(...chunk) }
      await sleep(250)
    }
    pending = failed
    if (pending.length) await sleep(800 * (round + 1))
  }
  return got
}

/**
 * The wallet's trade history from chain: every signature that touched the wallet (up to SIG_LIMIT), parsed into
 * buy / sell / claim events. localStorage only caches transactions already read, so a reconnect or another device
 * rebuilds the same history from chain.
 */
const SIG_LIMIT = 150

export async function fetchUserHistory(conn: Connection, owner: PublicKey): Promise<UserEvent[]> {
  const o = owner.toBase58()
  let store: { owner: string; seen: string[]; events: UserEvent[] } = { owner: o, seen: [], events: [] }
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s?.owner === o && Array.isArray(s.seen) && Array.isArray(s.events)) store = s } catch { /* fresh */ }
  const seen = new Set(store.seen)
  let sigs: SigInfo[] = []
  try { sigs = await conn.getSignaturesForAddress(owner, { limit: SIG_LIMIT }) } catch { return store.events }
  const todo = sigs.filter((s) => !s.err && !seen.has(s.signature)).map((s) => s.signature)
  if (todo.length) {
    const txs = await fetchParsedBatched(conn, todo)
    for (const [sig, tx] of txs) {
      if (tx) store.events.push(...parse(sig, tx, o))
      seen.add(sig)
    }
    store.seen = [...seen]
    try { localStorage.setItem(KEY, JSON.stringify(store)) } catch { /* private mode or quota */ }
  }
  return store.events
}
