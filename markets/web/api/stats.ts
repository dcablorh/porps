/**
 * Porps traction, computed from chain. Every trade on a Porps market pays the 2% pm-AMM fee on
 * its mUSDC leg: half to the protocol DAO, half to the market creator, which is the Porps keeper's
 * mUSDC account. So the keeper account's history lists every Porps trade. For each trade we read
 * the trader (fee payer), the mUSDC they paid or received, the fee and the market from the parsed
 * transaction. Markets opened through porps_resolver have the resolver's authority PDA as creator,
 * so its mUSDC account is read the same way. Cached in memory and at the CDN for a minute.
 */
import { Connection, PublicKey, type ParsedTransactionWithMeta } from '@solana/web3.js'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'

const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com'
const PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y')
// Stats count the USDC markets (SOL-collateral volume is not included yet).
const MUSDC = process.env.PORPS_USDC_MINT || '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
const BUILDER = process.env.PORPS_BUILDER || 'AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre'
const DAO = '4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph'
const RESOLVER_ID = new PublicKey(process.env.PORPS_RESOLVER_PROGRAM_ID || '7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s')
/** porps_resolver's authority PDA: the pm-AMM authority (and fee creator) of markets opened through it. */
const RESOLVER_AUTH = PublicKey.findProgramAddressSync([Buffer.from('authority')], RESOLVER_ID)[0].toBase58()
const CREATORS = [BUILDER, RESOLVER_AUTH]
/** Porps markets started on 5 Dec 2026; nothing earlier is ours. */
const SINCE = Number(process.env.STATS_SINCE || 1796428800)
/** Team test wallets, shown separately so the headline numbers are outside users only. */
const INTERNAL = new Set((process.env.PORPS_INTERNAL_WALLETS || '25qTuvVEHfjJXRe5S47nRJ5BuzbEkv8psYZE5dNSqBek').split(',').map((s) => s.trim()).filter(Boolean))

export interface Trade { sig: string; ts: number; trader: string; market: string; side: 'up' | 'down'; kind: 'buy' | 'sell'; usdc: number; fee: number }

const trades = new Map<string, Trade>()
const skipped = new Set<string>()
const newest = new Map<string, string>()
/** Signatures that include the builder wallet (the keeper's own transactions), and the cursor to fetch only newer ones. */
const keeperSet = new Set<string>()
let newestKeeper: string | undefined
let keeperHead: string | undefined
let cached: { at: number; body: unknown } | null = null

const yesMintCache = new Map<string, string>()
function yesMint(market: string) {
  let m = yesMintCache.get(market)
  if (!m) {
    m = PublicKey.findProgramAddressSync([Buffer.from('yes_mint'), new PublicKey(market).toBuffer()], PROGRAM_ID)[0].toBase58()
    yesMintCache.set(market, m)
  }
  return m
}

function parseTrade(sig: string, tx: ParsedTransactionWithMeta | null): Trade | null {
  if (!tx?.meta || tx.meta.err) return null
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58())
  const trader = keys[0]
  if (trader === BUILDER) return null
  const pre = tx.meta.preTokenBalances || []
  const post = tx.meta.postTokenBalances || []
  const delta = (owner: string, mint = MUSDC) => {
    const b = (arr: typeof pre) => arr.filter((x) => x.owner === owner && x.mint === mint).reduce((s, x) => s + Number(x.uiTokenAmount.uiAmount || 0), 0)
    return b(post) - b(pre)
  }
  const creatorFee = Math.max(...CREATORS.map((c) => delta(c)))
  if (creatorFee <= 0) return null
  const fee = creatorFee + Math.max(delta(DAO), 0)
  const vault = post.find((x) => x.mint === MUSDC && x.owner && ![trader, DAO, ...CREATORS].includes(x.owner))
  if (!vault?.owner) return null
  const market = vault.owner
  const t = delta(trader)
  // the outcome token that moved (a trader may hold an empty account for the other side)
  const moved = post.filter((x) => x.owner === trader && x.mint !== MUSDC).map((x) => {
    const was = pre.find((y) => y.accountIndex === x.accountIndex)
    return { mint: x.mint, d: Math.abs(Number(x.uiTokenAmount.uiAmount || 0) - Number(was?.uiTokenAmount.uiAmount || 0)) }
  }).sort((a, b) => b.d - a.d)[0]
  const side = moved?.mint === yesMint(market) ? 'up' : 'down'
  const kind = t < 0 ? 'buy' : 'sell'
  const usdc = kind === 'buy' ? -t : t + fee
  return { sig, ts: tx.blockTime || 0, trader, market, side, kind, usdc: Math.round(usdc * 1e6) / 1e6, fee: Math.round(fee * 1e6) / 1e6 }
}

async function sync(conn: Connection) {
  const sigs: { signature: string; blockTime?: number | null; err: unknown; memo?: string | null }[] = []
  const heads = new Map<string, string>()
  for (const creator of CREATORS) {
    const ata = getAssociatedTokenAddressSync(new PublicKey(MUSDC), new PublicKey(creator), true).toBase58()
    let before: string | undefined
    for (let page = 0; page < 10; page++) {
      const batch = await conn.getSignaturesForAddress(new PublicKey(ata), { before, until: newest.get(ata), limit: 1000 })
      if (page === 0 && batch[0]) heads.set(ata, batch[0].signature)
      sigs.push(...batch)
      if (batch.length < 1000 || (batch.at(-1)?.blockTime || 0) < SINCE) break
      before = batch.at(-1)!.signature
    }
  }
  // The keeper's own transactions (opens, deposits, withdrawals, resolves, claims) touch its mUSDC account too, but they all
  // include the builder wallet, so its signature list tells us what to skip without parsing hundreds of transactions.
  const keeperSigs = new Set<string>()
  {
    let before: string | undefined
    for (let page = 0; page < 10; page++) {
      const batch = await conn.getSignaturesForAddress(new PublicKey(BUILDER), { before, until: newestKeeper, limit: 1000 })
      if (page === 0 && batch[0]) keeperHead = batch[0].signature
      batch.forEach((b) => keeperSet.add(b.signature))
      if (batch.length < 1000 || (batch.at(-1)?.blockTime || 0) < SINCE) break
      before = batch.at(-1)!.signature
    }
    keeperSet.forEach((x) => keeperSigs.add(x))
  }
  // Keeper opens and resolves carry a Porps memo and are never trades.
  const todo = sigs.filter((s) => !s.err && !keeperSigs.has(s.signature) && !(s.memo && s.memo.includes('"p":"porps"')) && (s.blockTime || 0) >= SINCE && !trades.has(s.signature) && !skipped.has(s.signature)).map((s) => s.signature)
  // The public devnet RPC rate-limits parsed-transaction batches, so go in small chunks with backoff
  // and keep whatever is parsed; the next call continues from there.
  let complete = true
  for (let i = 0; i < todo.length; i += 10) {
    const chunk = todo.slice(i, i + 10)
    let txs: (ParsedTransactionWithMeta | null)[] | null = null
    for (let attempt = 0; attempt < 4 && !txs; attempt++) {
      try { txs = await conn.getParsedTransactions(chunk, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' }) }
      catch { await new Promise((r) => setTimeout(r, 800 * (attempt + 1))) }
    }
    if (!txs) { complete = false; break }
    txs.forEach((tx, j) => {
      const t = parseTrade(chunk[j], tx)
      if (t) trades.set(t.sig, t)
      else if (tx) skipped.add(chunk[j])
    })
  }
  if (!complete) return false
  for (const [ata, sig] of heads) newest.set(ata, sig)
  if (keeperHead) newestKeeper = keeperHead
  return true
}

/** Every Porps market and its asset and horizon, read from the market name the keeper wrote. */
const NAME_RE = /([A-Z]{2,6}) ≥ \$[\d.]+ · [^\u0000]+? · (15m|1h)/
async function marketInfo(conn: Connection) {
  const lists = await Promise.all(CREATORS.map((c) => conn.getProgramAccounts(PROGRAM_ID, { filters: [{ dataSize: 443 }, { memcmp: { offset: 8, bytes: c } }] })))
  const info = new Map<string, { asset: string; horizon: string }>()
  for (const a of lists.flat()) {
    const r = NAME_RE.exec(new TextDecoder().decode(a.account.data))
    if (r) info.set(a.pubkey.toBase58(), { asset: r[1], horizon: r[2] })
  }
  return { count: info.size, info }
}

export async function computeStats() {
  const conn = new Connection(RPC, 'confirmed')
  const [synced, { count: markets, info }] = await Promise.all([sync(conn), marketInfo(conn)])
  const everything = [...trades.values()].sort((a, b) => b.ts - a.ts)
  const all = everything.filter((t) => !INTERNAL.has(t.trader))
  const internal = everything.length - all.length
  const users = new Set(all.map((t) => t.trader))
  const byDay = new Map<string, { trades: number; volume: number; fees: number; users: Set<string> }>()
  for (const t of all) {
    const d = new Date(t.ts * 1000).toISOString().slice(0, 10)
    const e = byDay.get(d) || { trades: 0, volume: 0, fees: 0, users: new Set<string>() }
    e.trades++; e.volume += t.usdc; e.fees += t.fee; e.users.add(t.trader)
    byDay.set(d, e)
  }
  const r = (n: number) => Math.round(n * 100) / 100
  type Agg = { trades: number; volume: number; fees: number; users: Set<string> }
  const group = (key: (t: Trade) => string) => {
    const g = new Map<string, Agg>()
    for (const t of all) {
      const k = key(t)
      const e = g.get(k) || { trades: 0, volume: 0, fees: 0, users: new Set<string>() }
      e.trades++; e.volume += t.usdc; e.fees += t.fee; e.users.add(t.trader)
      g.set(k, e)
    }
    return Object.fromEntries([...g.entries()].map(([k, e]) => [k, { trades: e.trades, volume: r(e.volume), fees: r(e.fees), users: e.users.size }]))
  }
  const marketsByAsset: Record<string, number> = {}
  for (const v of info.values()) marketsByAsset[v.asset] = (marketsByAsset[v.asset] || 0) + 1
  return {
    updatedAt: Math.floor(Date.now() / 1000),
    partial: !synced,
    builder: BUILDER,
    markets,
    users: users.size,
    trades: all.length,
    volume: r(all.reduce((s, t) => s + t.usdc, 0)),
    fees: r(all.reduce((s, t) => s + t.fee, 0)),
    marketsTraded: new Set(all.map((t) => t.market)).size,
    internalTrades: internal,
    upShare: all.length ? r(all.filter((t) => t.side === 'up').length / all.length) : 0,
    days: [...byDay.entries()].sort().map(([day, e]) => ({ day, trades: e.trades, volume: r(e.volume), fees: r(e.fees), users: e.users.size })),
    last24: (() => { const c = Date.now() / 1000 - 86400; const l = all.filter((t) => t.ts >= c); return { users: new Set(l.map((t) => t.trader)).size, trades: l.length, volume: r(l.reduce((s, t) => s + t.usdc, 0)), fees: r(l.reduce((s, t) => s + t.fee, 0)) } })(),
    byAsset: group((t) => info.get(t.market)?.asset || 'SOL'),
    byHorizon: group((t) => info.get(t.market)?.horizon || '15m'),
    byMarket: group((t) => t.market),
    marketsByAsset,
    recent: all.slice(0, 25).map((t) => ({ ...t, asset: info.get(t.market)?.asset || 'SOL', horizon: info.get(t.market)?.horizon || '' })),
  }
}

export default async function handler(_req: unknown, res: { setHeader(k: string, v: string): void; status(n: number): { json(b: unknown): void } }) {
  try {
    if (!cached || Date.now() - cached.at > 30_000 || (cached.body as { partial?: boolean }).partial) cached = { at: Date.now(), body: await computeStats() }
    res.setHeader('cache-control', 's-maxage=60, stale-while-revalidate=300')
    res.status(200).json(cached.body)
  } catch (e) {
    res.status(503).json({ error: 'stats unavailable', detail: String((e as Error).message || e).slice(0, 160) })
  }
}
