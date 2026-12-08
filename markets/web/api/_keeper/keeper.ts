// GENERATED from markets/keeper/src/keeper.ts by scripts/sync-keeper.sh. Edit the original.
import { ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, TransactionInstruction } from '@solana/web3.js'
import { AnchorProvider, BN, Wallet } from '@anchor-lang/core'
import { createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction, createSyncNativeInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token'
import { SystemProgram } from '@solana/web3.js'
import { PmAmmClient, type MarketAccount } from '@pm-amm/sdk'
import {
  ALL_ASSETS, ASSETS, COLLATERALS, SHORT_ROUNDS_MIN_SOL, PM_AMM_MIN_DURATION_SECS, PRESENCE_WALLET, PRESENCE_WINDOW_SECS, roundAllowed, SHORT_HANDOFF_SECS, HORIZONS, MAX_OPEN_PRINT_AGE_SECS, MIN_CREATE_REMAINING_SECS, MIN_DURATION_SECS,
  MIN_SOL_TO_CREATE, WSOL_KEEP_FOR_LIQUIDITY, WSOL_UNWRAP_TARGET_SOL, PM_AMM_PROGRAM_ID, RESOLVE_GRACE_SECS, RPC_URL, SOL_FEE_RESERVE, USDC_MINT, WSOL_MINT,
  type Asset, type Collateral, type Horizon,
} from './config.js'
import { formatFixed, readPrints, toFixedDp, type PythPrint } from './pyth.js'
import { memoIx, type OpenRecord, type ResolveRecord } from './audit.js'
import { R, RESOLVER_AUTHORITY, resolverStatus, useResolverFor, type ResolverStatus } from './resolver.js'

const MARKET_SIZE = 443

/**
 * RPC fetch with a hard per-attempt timeout and devnet fallbacks. web3.js retries HTTP 429 on its own with growing
 * delays and no cap, so on Vercel (where public devnet rate-limits the function's egress) a tick could spin on 429s
 * until the 60 s function limit and /api/keeper answered 504. Here a 429/5xx/timeout moves to the next devnet RPC.
 */
const RPC_FALLBACKS = Array.from(new Set([RPC_URL, 'https://devnet.rpcpool.com', 'https://solana-devnet.api.onfinality.io/public', 'https://api.devnet.solana.com']))
const rpcSleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/**
 * Try the devnet RPCs in parallel and use the first good answer. A 429/5xx, a timeout, or a JSON-RPC "rate limited"
 * error in a 200 body counts as bad. Later rounds back off a little. Bounded overall (~14 s worst case).
 */
export async function keeperRpcFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const orig = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  const urls = Array.from(new Set([orig, ...RPC_FALLBACKS]))
  const base: RequestInit = { ...(init || {}) }
  delete (base as { signal?: unknown }).signal
  let last: unknown = new Error('Could not reach Solana devnet')
  for (let round = 0; round < 3; round++) {
    const controllers = urls.map(() => new AbortController())
    const attempt = async (u: string, i: number) => {
      const timer = setTimeout(() => controllers[i].abort(), 4_000)
      try {
        const r = await fetch(u, { ...base, signal: controllers[i].signal })
        const text = await r.text()
        if (r.status === 429 || r.status >= 500) throw new Error(`rpc ${r.status} from ${new URL(u).host}`)
        if (/"error"\s*:\s*\{[^}]*"code"\s*:\s*(429|-32429)/.test(text) || /rate.?limit|too many requests/i.test(text.slice(0, 400)) && /"error"/.test(text.slice(0, 400))) {
          throw new Error(`rpc rate limited (json) from ${new URL(u).host}`)
        }
        return new Response(text, { status: r.status, statusText: r.statusText, headers: r.headers })
      } finally { clearTimeout(timer) }
    }
    try {
      const winner = await Promise.any(urls.map((u, i) => attempt(u, i)))
      controllers.forEach((c) => c.abort())
      return winner
    } catch (e) {
      const errs = (e as { errors?: unknown[] }).errors
      last = errs?.length ? errs[errs.length - 1] : e
    }
    await rpcSleep(400 * (round + 1))
  }
  throw last
}
/** Shape of markets/resolver/client used for missed-window Hermes settles (loaded at runtime, box keeper only). */
interface HermesClient {
  fetchPorpsMarket(conn: Connection, pda: PublicKey): Promise<{ feedId: string } | null>
  resolveWithHermes(conn: Connection, kp: Keypair, pda: PublicKey, endTs: number, feedId: string): Promise<{ signature: string; priceSource: string; audit: { outcome: 'up' | 'down' } }>
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const now = () => Math.floor(Date.now() / 1000)
const pad = (n: number) => String(n).padStart(2, '0')
export const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a)

/**
 * Deterministic market id per (horizon, window end): the box keeper and the serverless keeper can
 * both try to open a window, and only the first create lands (the PDA already exists for the second).
 */
export function marketIdFor(a: Asset, h: Horizon, endTs: number, c: Collateral) {
  const ai = ALL_ASSETS.findIndex((x) => x.symbol === a.symbol)
  // Horizon code in the ones digit (15m = 1 and 1h = 2 are unchanged so existing markets keep their ids).
  const code: Record<string, number> = { '15m': 1, '1h': 2, '5m': 3, '30m': 4, '45m': 5 }
  return c.idBase + Math.floor(endTs / 60) * 100 + ai * 10 + (code[h.label] ?? 1)
}

/** Market name, at most 64 bytes: "SOL ≥ $142.3150 · Dec 05 09:15 UTC · 15m". */
export function marketName(a: Asset, strike: bigint, endTs: number, h: Horizon) {
  const d = new Date(endTs * 1000)
  const when = `${MONTHS[d.getUTCMonth()]} ${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
  const name = `${a.symbol} ≥ $${formatFixed(strike, a.dp)} · ${when} · ${h.label}`
  if (Buffer.byteLength(name) > 64) throw new Error(`market name too long: ${name}`)
  return name
}

export const nameOf = (m: MarketAccount) => new TextDecoder().decode(Uint8Array.from(m.name as number[])).replace(/\0+$/, '')

/** Parse a Porps market name back into strike and horizon. Returns null for other markets. */
export function parseName(name: string): { asset: Asset; strike: string; horizon: string } | null {
  const r = /^([A-Z]+) ≥ \$(\d+\.\d+) · .+ · (\w+)$/.exec(name)
  const asset = r && ALL_ASSETS.find((a) => a.symbol === r[1])
  if (!r || !asset || r[2].split('.')[1].length !== asset.dp) return null
  return { asset, strike: r[2], horizon: r[3] }
}

/** UP (YES) wins iff the settle print is at or above the strike, both at the asset's decimals. */
export function winner(settle: bigint, strike: string): 'yes' | 'no' {
  return settle >= BigInt(strike.replace('.', '')) ? 'yes' : 'no'
}

export interface LedgerEntry {
  horizon: string; end: number; strike: string; open?: string; resolve?: string; winner?: string; recovered?: string[]
  /** Missed the push-feed settle window; Hermes is tried at most once (and only when PYTH_API_KEY is set). */
  missed?: boolean
}
export interface Ledger {
  /** market PDA -> tx signatures and facts, kept for reporting (the chain is the source of truth). */
  markets: Record<string, LedgerEntry>
  /** Shared pm-AMM faucet: last successful claim per wallet and when the daily cap lifts. */
  faucet?: { capUntil?: number; last?: Record<string, { at: number; sig?: string }> }
}

export interface LedgerStore { load(): Ledger | null; save(l: Ledger): void }

export class Keeper {
  conn = new Connection(RPC_URL, { commitment: 'confirmed', fetch: keeperRpcFetch, disableRetryOnRateLimit: true })
  client: PmAmmClient
  ledger: Ledger = { markets: {} }
  lastFaucet = 0
  private warned = new Map<string, number>()
  warnOnce(k: string, msg: string) { if (Date.now() - (this.warned.get(k) || 0) > 30 * 60_000) { this.warned.set(k, Date.now()); log(msg) } }
  private missedWindow = new Set<string>()
  /** Markets whose liquidity is already back (or that had nothing to claim), per process. */
  done = new Set<string>()
  /** porps_resolver status, refreshed every few minutes. */
  rs: ResolverStatus | null = null
  rsAt = 0

  constructor(public kp: Keypair, private store?: LedgerStore) {
    // Confirm by polling getSignatureStatuses instead of the websocket: after the box pauses/resumes the
    // websocket goes stale and every landed tx reports "not confirmed in 30 seconds".
    const conn = this.conn as unknown as { confirmTransaction: (s: unknown, c?: unknown) => Promise<unknown> }
    conn.confirmTransaction = async (strategy: unknown) => {
      const st = strategy as { signature?: string; lastValidBlockHeight?: number }
      const sig = typeof strategy === 'string' ? strategy : st.signature!
      const deadline = Date.now() + 30_000
      while (Date.now() < deadline) {
        const r = (await this.conn.getSignatureStatuses([sig]).catch(() => ({ value: [null] }))).value[0]
        if (r?.err) throw new Error(`Transaction ${sig} failed: ${JSON.stringify(r.err)}`)
        if (r && (r.confirmationStatus === 'confirmed' || r.confirmationStatus === 'finalized')) return { context: { slot: r.slot }, value: { err: null } }
        if (st.lastValidBlockHeight && (await this.conn.getBlockHeight('confirmed')) > st.lastValidBlockHeight) break
        await new Promise((res) => setTimeout(res, 1500))
      }
      throw new Error(`Transaction ${sig} was not confirmed in time`)
    }
    this.client = PmAmmClient.fromProvider(new AnchorProvider(this.conn, new Wallet(kp), { commitment: 'confirmed' }), PM_AMM_PROGRAM_ID, USDC_MINT)
    this.ledger = store?.load() || { markets: {} }
    for (const [id, e] of Object.entries(this.ledger.markets)) {
      if (e.missed && !e.resolve) this.missedWindow.add(id)
    }
  }
  save() {
    this.store?.save(this.ledger)
  }
  get me() {
    return this.kp.publicKey
  }

  async resolver() {
    if (Date.now() - this.rsAt > 5 * 60_000) {
      const prev = this.rs?.why
      this.rs = await resolverStatus(this.conn, this.me).catch((e) => ({ deployed: false, ready: false, why: short(e), feeds: new Set<string>() }))
      this.rsAt = Date.now()
      if (this.rs.why !== prev) log(`resolver: ${this.rs.why}`)
    }
    return this.rs!
  }

  /** Markets whose pm-AMM authority is the keeper (direct path) or the resolver's authority PDA. */
  async ownMarkets(withResolver = false) {
    const ns = this.client.program.account as unknown as { market: { all(f: unknown[]): Promise<{ publicKey: PublicKey; account: unknown }[]> } }
    const q = (auth: PublicKey) => ns.market.all([{ dataSize: MARKET_SIZE }, { memcmp: { offset: 8, bytes: auth.toBase58() } }])
    const [mine, viaPda] = await Promise.all([q(this.me), withResolver ? q(RESOLVER_AUTHORITY) : Promise.resolve([])])
    return [
      ...mine.map((a) => ({ pda: a.publicKey as PublicKey, m: a.account as unknown as MarketAccount, viaResolver: false })),
      ...viaPda.map((a) => ({ pda: a.publicKey as PublicKey, m: a.account as unknown as MarketAccount, viaResolver: true })),
    ]
  }

  async balances() {
    const sol = (await this.conn.getBalance(this.me)) / LAMPORTS_PER_SOL
    let usdc = 0
    try {
      usdc = Number((await this.conn.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, this.me))).value.uiAmount)
    } catch { /* no account yet */ }
    let wsol = 0
    try {
      wsol = Number((await this.conn.getTokenAccountBalance(getAssociatedTokenAddressSync(WSOL_MINT, this.me))).value.uiAmount)
    } catch { /* no account yet */ }
    return { sol, usdc, wsol }
  }

  /** The house vault can fund a new market in this token without dipping into the SOL kept for rent and fees. */
  async canFund(c: Collateral, amount: number) {
    const b = await this.balances()
    if (c.key === 'usdc') return b.usdc >= amount
    return b.wsol + Math.max(0, b.sol - SOL_FEE_RESERVE) >= amount
  }

  /** SOL markets take wrapped SOL: wrap just the shortfall into the builder's wSOL account. */
  async wrapSol(amount: number) {
    const { wsol } = await this.balances()
    const need = Math.ceil((amount - wsol) * 1e9)
    if (need <= 0) return
    const ata = getAssociatedTokenAddressSync(WSOL_MINT, this.me)
    const sig = await this.send([createAssociatedTokenAccountIdempotentInstruction(this.me, ata, this.me, WSOL_MINT), SystemProgram.transfer({ fromPubkey: this.me, toPubkey: ata, lamports: need }), createSyncNativeInstruction(ata)])
    log(`wrapped ${need / 1e9} SOL for SOL-market liquidity sig=${sig}`)
  }

  /**
   * SOL-collateral markets return the builder's liquidity as wSOL, so native SOL (used for market rent) drains while
   * wSOL grows. When native SOL falls below WSOL_UNWRAP_TARGET_SOL, unwrap returned wSOL back to native SOL, keeping
   * WSOL_KEEP_FOR_LIQUIDITY wSOL for SOL-round liquidity.
   */
  private lastUnwrapAt = 0
  async unwrapReturnedWsol() {
    if (Date.now() - this.lastUnwrapAt < 60_000) return
    const b = await this.balances()
    if (b.sol >= WSOL_UNWRAP_TARGET_SOL) return
    const excess = Math.floor((b.wsol - WSOL_KEEP_FOR_LIQUIDITY) * 1e9) / 1e9
    if (excess < 0.01) return
    this.lastUnwrapAt = Date.now()
    const ata = getAssociatedTokenAddressSync(WSOL_MINT, this.me)
    const keep = Math.max(0, Math.round((b.wsol - excess) * 1e9))
    const ixs = [createCloseAccountInstruction(ata, this.me, this.me), createAssociatedTokenAccountIdempotentInstruction(this.me, ata, this.me, WSOL_MINT)]
    if (keep > 0) ixs.push(SystemProgram.transfer({ fromPubkey: this.me, toPubkey: ata, lamports: keep }), createSyncNativeInstruction(ata))
    try {
      const sig = await this.send(ixs)
      log(`unwrapped ${excess} wSOL to native SOL (was ${b.sol.toFixed(4)} native, ${b.wsol.toFixed(4)} wSOL; kept ${keep / 1e9} wSOL for SOL-round liquidity) sig=${sig}`)
    } catch (err) { log('unwrap wSOL failed', short(err)) }
  }

  async send(ixs: TransactionInstruction[]) {
    return this.client.sendIxs(ixs)
  }

  /** Create the market for window [start, start + h) with strike = the current Pyth print. */
  async createMarket(a: Asset, h: Horizon, endTs: number, print: PythPrint, c: Collateral, viaResolver = false) {
    const strike = toFixedDp(print.price, print.exponent, a.dp)
    const name = marketName(a, strike, endTs, h)
    const marketId = marketIdFor(a, h, endTs, c)
    const liq = c.liq[h.label]
    const market = this.client.marketPda(marketId)
    const record: OpenRecord = {
      p: 'porps', v: 1, t: 'open', a: a.symbol, m: market.toBase58(), h: h.label,
      feed: a.account.toBase58(), fid: a.feedId,
      px: print.price.toString(), ex: print.exponent, pt: print.publishTime, c: print.conf.toString(), k: formatFixed(strike, a.dp), end: endTs,
    }
    if (viaResolver) record.r = R.RESOLVER_PROGRAM_ID.toBase58()
    if (c.key === 'sol') await this.wrapSol(liq)
    const deposit = await this.client.ix.depositLiquidity({ signer: this.me, market, amount: new BN(Math.round(liq * 10 ** c.decimals)), collateralMint: c.mint })
    const cu = () => ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 })
    let sig: string
    if (viaResolver) {
      // create_market (strike read on chain from the same push account) carries ~20 accounts, so one tx
      // with the deposit and memo exceeds 1232 bytes; the deposit and audit memo go in a second tx.
      // Both touch the market account, so readers still find the memo by the market's signatures.
      // a previous attempt may have created the market but failed to fund it: skip straight to the deposit
      const create = (await this.conn.getAccountInfo(market, 'confirmed')) ? 'exists' : await this.send([cu(), R.createMarketIx({ admin: this.me, marketId, endTs, horizonSecs: h.secs, name, feedId: a.feedId, priceUpdate: a.account, initialPriceBps: 5000 })])
      log(`resolver create_market ${market.toBase58()} sig=${create}`)
      sig = await this.send([cu(), deposit, memoIx(record, this.me)])
    } else {
      sig = await this.send([cu(), await this.client.ix.initializeMarket({ authority: this.me, marketId, endTs, name, initialPriceBps: 5000, collateralMint: c.mint }), deposit, memoIx(record, this.me)])
    }
    this.ledger.markets[market.toBase58()] = { horizon: h.label, end: endTs, strike: record.k, open: sig }
    this.save()
    log(`created ${a.symbol} ${h.label} ${c.sym} (house liquidity ${liq} ${c.sym}) ${name}${viaResolver ? ' via porps_resolver' : ''} market=${market.toBase58()} sig=${sig}`)
    return { market, sig }
  }

  /** Pull the seeded liquidity out once trading has ended; pm-AMM refuses withdrawals after resolution. */
  async withdrawBeforeResolve(pda: PublicKey) {
    const lp = await this.client.fetchLpPosition(pda, this.me)
    if (!lp || lp.shares.isZero()) return
    try {
      const sig = await this.client.send.withdrawLiquidity(pda, lp.shares)
      const e = this.ledger.markets[pda.toBase58()]
      if (e) { e.recovered = [sig]; this.save() }
      log(`withdrew liquidity from ${pda.toBase58()} sig=${sig}`)
    } catch (err) { log('withdraw before resolve skipped', short(err)) }
  }

  async resolve(pda: PublicKey, m: MarketAccount, print: PythPrint, stale: boolean) {
    const parsed = parseName(nameOf(m))
    if (!parsed) return
    await this.withdrawBeforeResolve(pda)
    const a = parsed.asset
    const settle = toFixedDp(print.price, print.exponent, a.dp)
    const w = winner(settle, parsed.strike)
    const record: ResolveRecord = {
      p: 'porps', v: 1, t: 'resolve', a: a.symbol, m: pda.toBase58(),
      feed: a.account.toBase58(), fid: a.feedId,
      px: print.price.toString(), ex: print.exponent, pt: print.publishTime, c: print.conf.toString(),
      s: formatFixed(settle, a.dp), k: parsed.strike, end: m.endTs.toNumber(), w,
      ...(stale ? { stale: true as const } : {}),
    }
    const sig = await this.send([
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
      await this.client.ix.resolveMarket({ signer: this.me, market: pda, side: w }),
      memoIx(record, this.me),
    ])
    const e = (this.ledger.markets[pda.toBase58()] ||= { horizon: parsed.horizon, end: record.end, strike: parsed.strike })
    e.resolve = sig
    e.winner = w
    this.save()
    log(`resolved ${nameOf(m)} settle=${record.s} -> ${w.toUpperCase()}${stale ? ' (stale)' : ''} sig=${sig}`)
  }

  /**
   * Settle a resolver-owned market with the permissionless `resolve`. The program checks the Pyth print
   * (feed, full verification, confidence, publish time inside its settle window) and writes the Audit PDA.
   */
  async resolveViaResolver(pda: PublicKey, m: MarketAccount, print: PythPrint) {
    const parsed = parseName(nameOf(m))
    if (!parsed) return
    // Already marked missed (and LP withdrawn). Do not touch it again this process or after a ledger reload.
    if (this.missedWindow.has(pda.toBase58())) return
    const rs = await this.resolver()
    const pm = await this.conn.getAccountInfo(R.porpsMarketPda(pda), 'confirmed')
    if (!pm || !rs.cfg) return
    const pmk = R.decodePorpsMarket(pm.data)
    const p = { feedId: print.feedIdHex, price: print.price, conf: print.conf, exponent: print.exponent, publishTime: print.publishTime, fullyVerified: print.verified }
    // Trading has already ended (caller only settles expired markets). Withdraw LP even if the
    // Pyth print is not yet in the window, or if the window was missed, so mUSDC is not stuck.
    await this.withdrawBeforeResolve(pda)
    const why = R.checkSettlePrint(p, rs.cfg, pmk)
    if (why === 'PriceBeforeExpiry') return
    if (why) {
      const id = pda.toBase58()
      if (why === 'PriceOutsideSettleWindow') {
        this.markMissed(id, parsed.horizon, m.endTs.toNumber(), parsed.strike)
        return
      }
      if (!this.missedWindow.has(id)) {
        log(`resolver: cannot settle ${id} yet (${why}); needs a print inside its settle window`)
      }
      return
    }
    const a = parsed.asset
    const settle = toFixedDp(print.price, print.exponent, a.dp)
    // on chain: UP iff settle >= strike at full precision (exponents normalised)
    const up = print.price * 10n ** BigInt(Math.max(0, print.exponent - pmk.strikeExpo)) >= pmk.strikePrice * 10n ** BigInt(Math.max(0, pmk.strikeExpo - print.exponent))
    const record: ResolveRecord = {
      p: 'porps', v: 1, t: 'resolve', a: a.symbol, m: pda.toBase58(),
      feed: a.account.toBase58(), fid: a.feedId,
      px: print.price.toString(), ex: print.exponent, pt: print.publishTime, c: print.conf.toString(),
      s: formatFixed(settle, a.dp), k: parsed.strike, end: m.endTs.toNumber(), w: up ? 'yes' : 'no',
      r: R.RESOLVER_PROGRAM_ID.toBase58(), audit: R.auditPda(pda).toBase58(),
    }
    const sig = await this.send([
      // the audit memo alone costs ~150-250k CU (long, non-ASCII); resolve + CPI ~45k
      ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 }),
      R.resolveIx(this.me, pda, a.account),
      memoIx(record, this.me),
    ])
    const e = (this.ledger.markets[pda.toBase58()] ||= { horizon: parsed.horizon, end: record.end, strike: parsed.strike })
    e.resolve = sig
    e.winner = record.w
    this.save()
    log(`resolved via porps_resolver ${nameOf(m)} settle=${record.s} -> ${record.w.toUpperCase()} audit=${record.audit} sig=${sig}`)
  }


  /** Remember a missed window once (ledger + memory) so later ticks and restarts do not retry it. */
  markMissed(id: string, horizon: string, end: number, strike: string) {
    if (this.missedWindow.has(id)) return
    this.missedWindow.add(id)
    const e = (this.ledger.markets[id] ||= { horizon, end, strike })
    e.missed = true
    this.save()
    const canHermes = !!(process.env.PYTH_API_KEY && process.env.PYTH_HERMES_URL)
    if (!canHermes) {
      log(`resolver: missed settle window for ${id}; Hermes skipped (no PYTH_API_KEY)`)
      return
    }
    log(`resolver: missed settle window for ${id}; scheduling Hermes in the background`)
    // Fire-and-forget. Never awaited by tick, so creation and push-feed settlement stay unblocked.
    const rec = this.ledger.markets[id]
    void this.runHermes(new PublicKey(id), rec.end, rec.strike, rec.horizon).catch((err) => log('Hermes fallback failed', id, short(err)))
  }

  /** One-shot Hermes settle with a hard timeout. Only called when PYTH_API_KEY is set. */
  async runHermes(pda: PublicKey, endTs: number, strike: string, horizon: string) {
    const id = pda.toBase58()
    const ms = Number(process.env.HERMES_TIMEOUT_MS || 8_000)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const r = await Promise.race([
        this.resolveViaHermes(pda, endTs),
        new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`Hermes timed out after ${ms}ms`)), ms) }),
      ])
      const e = (this.ledger.markets[id] ||= { horizon, end: endTs, strike })
      e.resolve = r.signature
      e.winner = r.audit.outcome === 'up' ? 'yes' : 'no'
      e.missed = true
      this.save()
      log(`resolved via Hermes ${id} source=${r.priceSource} settle=${r.audit.outcome} sig=${r.signature}`)
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  async resolveViaHermes(pda: PublicKey, endTs: number) {
    // Box keeper only: the serverless copy has no resolver client, so this import fails there and the window stays missed.
    const path = '../../resolver/client'
    const { resolveWithHermes, fetchPorpsMarket } = (await import(path)) as HermesClient
    const m = await fetchPorpsMarket(this.conn, pda)
    if (!m) throw new Error(`not a porps market: ${pda.toBase58()}`)
    return resolveWithHermes(this.conn, this.kp, pda, endTs, m.feedId)
  }

  private async withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T | undefined> {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        p,
        new Promise<T>((_, rej) => { timer = setTimeout(() => rej(new Error(`${label} timed out`)), ms) }),
      ])
    } catch (err) {
      log(label, short(err))
      return undefined
    } finally {
      if (timer) clearTimeout(timer)
    }
  }


  /** After resolution: claim LP residuals if we still hold LP shares, then redeem any winning tokens. */
  async recover(pda: PublicKey, m: MarketAccount) {
    const key = pda.toBase58()
    const sigs: string[] = []
    const lp = await this.client.fetchLpPosition(pda, this.me).catch(() => null)
    if (lp && !lp.shares.isZero()) {
      try { sigs.push(await this.client.send.claimLpResiduals(pda)) } catch (err) { log('claimLpResiduals skipped', short(err)) }
    }
    const side = m.winningSide === 1 ? this.client.yesMint(pda) : this.client.noMint(pda)
    const bal = await this.conn.getTokenAccountBalance(getAssociatedTokenAddressSync(side, this.me)).catch(() => null)
    if (bal && Number(bal.value.amount) > 0) sigs.push(await this.client.send.claimWinnings(pda))
    this.done.add(key)
    const e = this.ledger.markets[key]
    if (e) { e.recovered = [...(e.recovered || []), ...sigs]; this.save() }
    if (sigs.length) log(`recovered liquidity from ${key} sigs=${sigs.join(',')}`)
  }

  /** Last time someone had the site open: newest "porps-presence v1" memo from PRESENCE_WALLET (written by /api/presence). */
  private presenceAt = 0
  private presenceReadAt = 0
  async lastVisit(): Promise<number> {
    if (Date.now() - this.presenceReadAt < 10_000) return this.presenceAt
    this.presenceReadAt = Date.now()
    try {
      const sigs = await this.conn.getSignaturesForAddress(new PublicKey(PRESENCE_WALLET), { limit: 40 }, 'confirmed')
      const hit = sigs.find((s) => !s.err && s.memo && /porps-presence v1/.test(s.memo))
      if (hit?.blockTime) this.presenceAt = Math.max(this.presenceAt, hit.blockTime)
    } catch (err) { this.warnOnce('presence', `presence read failed: ${short(err)}`) }
    return this.presenceAt
  }

  /** Deadline for this tick (ms epoch); set by the serverless endpoint so one invocation stays under the function limit. */
  tickDeadline = Infinity
  outOfTime() { return Date.now() > this.tickDeadline }

  /** True if the market for this window already exists on chain (created by the other keeper). */
  async marketExists(a: Asset, h: Horizon, endTs: number, c: Collateral) {
    try {
      const info = await this.conn.getAccountInfo(this.client.marketPda(marketIdFor(a, h, endTs, c)), 'confirmed')
      return !!info && info.owner.equals(PM_AMM_PROGRAM_ID)
    } catch { return false }
  }

  async openWindows(porps: { pda: PublicKey; m: MarketAccount; p: ReturnType<typeof parseName> }[], prints: Map<string, PythPrint>, rs: ResolverStatus, t: number) {
    const b0 = await this.balances()
    // Fee/rent budget: native SOL above the reserve, plus wrapped SOL the builder can unwrap (it is still its SOL).
    // Count all of the builder's SOL, native plus wrapped: the unwrap step below turns returned wSOL back into native
    // SOL for rent, so subtracting SOL_FEE_RESERVE here switched short rounds off while the builder still had ~0.4 SOL.
    let feeSol = b0.sol + b0.wsol
    let nativeSol = b0.sol
    const visited = t - (await this.lastVisit()) <= PRESENCE_WINDOW_SECS
    for (const h of HORIZONS) {
      const isShort = h.secs < 3600
      if (isShort && !visited) continue // short rounds only while someone is on the site (each market costs ~0.028 SOL rent)
      if (isShort && feeSol < SHORT_ROUNDS_MIN_SOL) { this.warnOnce(`short-${h.label}`, `spendable SOL ${feeSol.toFixed(3)} < ${SHORT_ROUNDS_MIN_SOL}, not opening ${h.label} rounds`); continue }
      const maxAge = h.secs <= 300 ? Math.min(MAX_OPEN_PRINT_AGE_SECS, 120) : h.secs <= 900 ? Math.max(MAX_OPEN_PRINT_AGE_SECS, 300) : Math.max(MAX_OPEN_PRINT_AGE_SECS, 900)
      for (const a of ASSETS) {
        const print = prints.get(a.symbol)
        const age = print ? t - print.publishTime : Infinity
        for (const c of COLLATERALS) {
          if (!roundAllowed(h.label, a.symbol, c.key)) continue
          const mine = porps.filter(({ m, p }) => p!.horizon === h.label && p!.asset.symbol === a.symbol && m.collateralMint.equals(c.mint))
          let end: number
          if (isShort) {
            // On demand: keep one tradable round per coin/token. When none is open (or the open one closes within
            // SHORT_HANDOFF_SECS), open a round that lasts about the timeframe (ends on the next whole minute at least that long away).
            // It is live from creation, so a visitor landing cold sees it on the next keeper tick.
            if (mine.some(({ m }) => m.endTs.toNumber() - t > SHORT_HANDOFF_SECS)) continue
            // Length ~ the timeframe, end on a whole minute: 5m rounds last 5m20s to 6m20s, 15m rounds 15m20s to 16m20s.
            // Both keepers derive the same end (and market id) unless their clocks straddle a minute boundary, and even
            // then the "already open" check above sees the first one on the next scan.
            end = Math.ceil((t + h.secs + 20) / 60) * 60
          } else {
            end = Math.floor(t / h.secs) * h.secs + h.secs
            if (end - t < Math.max(PM_AMM_MIN_DURATION_SECS, Math.min(MIN_CREATE_REMAINING_SECS, h.secs - 60))) continue
          }
          if (mine.some(({ m }) => m.endTs.toNumber() === end)) continue
          if (!print || age > maxAge) { this.warnOnce(`stale-${a.symbol}-${h.label}`, `${a.symbol} print is stale (${Number.isFinite(age) ? age + 's' : 'missing'}), not opening ${h.label}`); continue }
          if (nativeSol < MIN_SOL_TO_CREATE) { this.warnOnce('lowsol', `low SOL for rent (${nativeSol.toFixed(4)} native), not creating ${a.symbol} ${h.label} ${c.sym}`); continue }
          const liq = c.liq[h.label] ?? 0
          if (!(liq > 0)) continue
          if (!(await this.canFund(c, liq))) { this.warnOnce(`fund-${c.key}-${h.label}`, `house vault cannot fund ${liq} ${c.sym} for ${h.label} ${c.sym} markets; skipping until topped up`); continue }
          // porps_resolver's config is pinned to the retired mUSDC mint, so USDC/SOL markets use the direct path
          // (the keeper resolves from the Pyth print and writes an audit memo).
          if (await this.marketExists(a, h, end, c)) continue
          const ok = await this.createMarket(a, h, end, print, c, false).then(() => true).catch(async (err) => {
            // The other keeper (box vs serverless twin) or an earlier tick can land the same deterministic market id first;
            // initialize_market then fails with "account already in use" (custom program error 0x0). That is not a failure.
            if (await this.marketExists(a, h, end, c)) { log('already created by the other keeper', a.symbol, h.label, c.sym); return false }
            log('create failed', a.symbol, h.label, c.sym, String(err).slice(0, 160))
            return false
          })
          if (this.outOfTime()) { log('tick budget used, finishing later'); return }
          if (ok) { nativeSol -= 0.03; feeSol -= 0.03 + (c.key === 'sol' ? liq : 0); porps.push({ pda: PublicKey.default, m: { endTs: { toNumber: () => end }, collateralMint: c.mint } as unknown as MarketAccount, p: { asset: a, strike: '', horizon: h.label } }) }
        }
      }
    }
  }

  async tick() {
    const started = Date.now()
    const t = now()
    const rs = await this.resolver()
    const [markets, prints] = await Promise.all([this.ownMarkets(rs.deployed), readPrints(this.conn, ALL_ASSETS)])
    const porps = markets.map((x) => ({ ...x, p: parseName(nameOf(x.m)) })).filter((x) => x.p)

    // 0. Keep enough native SOL for rent by unwrapping returned wSOL.
    await this.unwrapReturnedWsol().catch((err) => log('unwrap wSOL failed', short(err)))

    // 1. Open windows first so a slow settle/recover, or a Hermes import, can never starve creation.
    await this.openWindows(porps, prints, rs, t)

    // 2. Settle expired markets on the first print at or after close (or the latest one after the grace window).
    //    Missed-window Hermes is background-only and never awaited here.
    for (const { pda, m, p, viaResolver } of porps) {
      if (this.outOfTime()) { log('tick budget used before settling finished, finishing next tick'); break }
      const end = m.endTs.toNumber()
      if (m.resolved || end > t) continue
      const print = prints.get(p!.asset.symbol)
      if (!print) continue
      if (viaResolver) {
        if (this.missedWindow.has(pda.toBase58())) continue
        // Push-feed window is closed; mark once and skip RPCs. Hermes (if PYTH_API_KEY is set) runs in the background.
        if (t - end > RESOLVE_GRACE_SECS) {
          this.markMissed(pda.toBase58(), p!.horizon, end, p!.strike)
          continue
        }
        await this.resolveViaResolver(pda, m, print).catch((err) => log('resolver resolve failed', pda.toBase58(), short(err)))
        continue
      }
      if (print.publishTime >= end) await this.resolve(pda, m, print, false).catch((err) => log('resolve failed', pda.toBase58(), short(err)))
      else if (t - end > RESOLVE_GRACE_SECS) await this.resolve(pda, m, print, true).catch((err) => log('resolve failed', pda.toBase58(), short(err)))
    }
    // 3. Recover liquidity from markets resolved in the last 3 hours (per-market cap so one RPC hang cannot stall the next tick).
    for (const { pda, m } of porps) {
      if (this.outOfTime()) break
      if (!m.resolved || this.done.has(pda.toBase58()) || t - m.endTs.toNumber() > 3 * 3600) continue
      await this.withTimeout(this.recover(pda, m), Math.max(1_000, Math.min(8_000, this.tickDeadline - Date.now())), `recover ${pda.toBase58()}`)
    }
    log(`tick ${Date.now() - started}ms`)
  }
}

export function short(err: unknown) {
  const e = err as { message?: string; logs?: string[] }
  return (e?.message || String(err)).split('\n')[0] + (e?.logs ? ` | ${e.logs.slice(-3).join(' | ')}` : '')
}
