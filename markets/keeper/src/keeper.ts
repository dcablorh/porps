import { ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, TransactionInstruction } from '@solana/web3.js'
import { AnchorProvider, BN, Wallet } from '@anchor-lang/core'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
import { PmAmmClient, type MarketAccount } from '@pm-amm/sdk'
import {
  ALL_ASSETS, ASSETS, ENABLE_15M_MIN_SOL, FAUCET_URL, HORIZONS, MAX_OPEN_PRINT_AGE_SECS, MIN_CREATE_REMAINING_SECS, MIN_DURATION_SECS,
  MIN_SOL_TO_CREATE, MUSDC_MINT, PM_AMM_PROGRAM_ID, RESOLVE_GRACE_SECS, RPC_URL,
  type Asset, type Horizon,
} from './config'
import { formatFixed, readPrints, toFixedDp, type PythPrint } from './pyth'
import { memoIx, type OpenRecord, type ResolveRecord } from './audit'
import { R, RESOLVER_AUTHORITY, resolverStatus, useResolverFor, type ResolverStatus } from './resolver'

const MARKET_SIZE = 443
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const now = () => Math.floor(Date.now() / 1000)
const pad = (n: number) => String(n).padStart(2, '0')
export const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a)

/**
 * Deterministic market id per (horizon, window end): the box keeper and the serverless keeper can
 * both try to open a window, and only the first create lands (the PDA already exists for the second).
 */
export function marketIdFor(a: Asset, h: Horizon, endTs: number) {
  const ai = ALL_ASSETS.findIndex((x) => x.symbol === a.symbol)
  return 1_000_000_000_000 + Math.floor(endTs / 60) * 100 + ai * 10 + (h.label === '1h' ? 2 : 1)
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

export interface Ledger {
  /** market PDA -> tx signatures and facts, kept for reporting (the chain is the source of truth). */
  markets: Record<string, { horizon: string; end: number; strike: string; open?: string; resolve?: string; winner?: string; recovered?: string[] }>
}

export interface LedgerStore { load(): Ledger | null; save(l: Ledger): void }

export class Keeper {
  conn = new Connection(RPC_URL, 'confirmed')
  client: PmAmmClient
  ledger: Ledger = { markets: {} }
  lastFaucet = 0
  private missedWindow = new Set<string>()
  /** Markets whose liquidity is already back (or that had nothing to claim), per process. */
  done = new Set<string>()
  /** porps_resolver status, refreshed every few minutes. */
  rs: ResolverStatus | null = null
  rsAt = 0

  constructor(public kp: Keypair, private store?: LedgerStore) {
    this.client = PmAmmClient.fromProvider(new AnchorProvider(this.conn, new Wallet(kp), { commitment: 'confirmed' }), PM_AMM_PROGRAM_ID, MUSDC_MINT)
    this.ledger = store?.load() || { markets: {} }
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
      usdc = Number((await this.conn.getTokenAccountBalance(getAssociatedTokenAddressSync(MUSDC_MINT, this.me))).value.uiAmount)
    } catch { /* no account yet */ }
    return { sol, usdc }
  }

  async topUpUsdc(need: number) {
    const { usdc } = await this.balances()
    if (usdc >= need || Date.now() - this.lastFaucet < 61 * 60_000) return
    this.lastFaucet = Date.now()
    const res = await fetch(FAUCET_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet: this.me.toBase58() }) })
    log('faucet', res.status, JSON.stringify(await res.json().catch(() => null)))
  }

  async send(ixs: TransactionInstruction[]) {
    return this.client.sendIxs(ixs)
  }

  /** Create the market for window [start, start + h) with strike = the current Pyth print. */
  async createMarket(a: Asset, h: Horizon, endTs: number, print: PythPrint, viaResolver = false) {
    const strike = toFixedDp(print.price, print.exponent, a.dp)
    const name = marketName(a, strike, endTs, h)
    const marketId = marketIdFor(a, h, endTs)
    const market = this.client.marketPda(marketId)
    const record: OpenRecord = {
      p: 'porps', v: 1, t: 'open', a: a.symbol, m: market.toBase58(), h: h.label,
      feed: a.account.toBase58(), fid: a.feedId,
      px: print.price.toString(), ex: print.exponent, pt: print.publishTime, c: print.conf.toString(), k: formatFixed(strike, a.dp), end: endTs,
    }
    if (viaResolver) record.r = R.RESOLVER_PROGRAM_ID.toBase58()
    const deposit = await this.client.ix.depositLiquidity({ signer: this.me, market, amount: new BN(h.liquidity * 1_000_000) })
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
      sig = await this.send([cu(), await this.client.ix.initializeMarket({ authority: this.me, marketId, endTs, name, initialPriceBps: 5000 }), deposit, memoIx(record, this.me)])
    }
    this.ledger.markets[market.toBase58()] = { horizon: h.label, end: endTs, strike: record.k, open: sig }
    this.save()
    log(`created ${a.symbol} ${h.label} ${name}${viaResolver ? ' via porps_resolver' : ''} market=${market.toBase58()} sig=${sig}`)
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
      if (why === 'PriceOutsideSettleWindow' && !this.missedWindow.has(id)) {
        this.missedWindow.add(id)
        log(`resolver: missed settle window for ${id}; trying Hermes historical print`)
        await this.resolveViaHermes(pda, m, pmk.feedId).catch((err) => log('Hermes fallback failed', id, short(err)))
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


  /** Post a Hermes historical print at end_ts and resolve against it (missed push-feed window). */
  async resolveViaHermes(pda: PublicKey, m: MarketAccount, feedId: string) {
    const { resolveWithHermes } = await import('../../resolver/client')
    const r = await resolveWithHermes(this.conn, this.kp, pda, m.endTs.toNumber(), feedId)
    const parsed = parseName(nameOf(m))
    const e = (this.ledger.markets[pda.toBase58()] ||= { horizon: parsed?.horizon || '', end: m.endTs.toNumber(), strike: parsed?.strike || '' })
    e.resolve = r.signature
    e.winner = r.audit.outcome === 'up' ? 'yes' : 'no'
    this.save()
    log(`resolved via Hermes ${nameOf(m)} source=${r.priceSource} settle=${r.audit.outcome} sig=${r.signature}`)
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

  async tick() {
    const t = now()
    const rs = await this.resolver()
    const [markets, prints] = await Promise.all([this.ownMarkets(rs.deployed), readPrints(this.conn, ALL_ASSETS)])
    const porps = markets.map((x) => ({ ...x, p: parseName(nameOf(x.m)) })).filter((x) => x.p)

    // 1. settle expired markets on the first print at or after close (or the latest one after the grace window)
    for (const { pda, m, p, viaResolver } of porps) {
      const end = m.endTs.toNumber()
      if (m.resolved || end > t) continue
      const print = prints.get(p!.asset.symbol)
      if (!print) continue
      if (viaResolver) { await this.resolveViaResolver(pda, m, print).catch((err) => log('resolver resolve failed', pda.toBase58(), short(err))); continue }
      if (print.publishTime >= end) await this.resolve(pda, m, print, false).catch((err) => log('resolve failed', pda.toBase58(), short(err)))
      else if (t - end > RESOLVE_GRACE_SECS) await this.resolve(pda, m, print, true).catch((err) => log('resolve failed', pda.toBase58(), short(err)))
    }
    // 2. recover liquidity from markets resolved in the last 3 hours
    for (const { pda, m } of porps) {
      if (!m.resolved || this.done.has(pda.toBase58()) || t - m.endTs.toNumber() > 3 * 3600) continue
      await this.recover(pda, m).catch((err) => log('recover failed', pda.toBase58(), short(err)))
    }
    // 3. open the current window for each asset and horizon if it is missing
    let { sol } = await this.balances()
    for (const h of HORIZONS) {
      if (h.secs < 3600 && sol < ENABLE_15M_MIN_SOL) continue
      const end = Math.floor(t / h.secs) * h.secs + h.secs
      const remaining = end - t
      if (remaining < Math.max(MIN_DURATION_SECS, Math.min(MIN_CREATE_REMAINING_SECS, h.secs - 60))) continue
      for (const a of ASSETS) {
        const print = prints.get(a.symbol)
        if (!print || t - print.publishTime > MAX_OPEN_PRINT_AGE_SECS) { log(`${a.symbol} print is stale, not opening ${h.label}`); continue }
        const exists = porps.some(({ m, p }) => m.endTs.toNumber() === end && p!.horizon === h.label && p!.asset.symbol === a.symbol)
        if (exists) continue
        if (sol < MIN_SOL_TO_CREATE) { log(`low SOL (${sol}), not creating ${a.symbol} ${h.label}`); continue }
        await this.topUpUsdc(h.liquidity + 10)
        await this.createMarket(a, h, end, print, useResolverFor(rs, a.symbol, t - print.publishTime)).catch((err) => log('create failed', a.symbol, h.label, short(err)))
        sol -= 0.03
      }
    }
  }
}

export function short(err: unknown) {
  const e = err as { message?: string; logs?: string[] }
  return (e?.message || String(err)).split('\n')[0] + (e?.logs ? ` | ${e.logs.slice(-3).join(' | ')}` : '')
}
