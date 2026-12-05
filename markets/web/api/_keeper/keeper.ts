// GENERATED from markets/keeper/src/keeper.ts by scripts/sync-keeper.sh. Edit the original.
import { ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, TransactionInstruction } from '@solana/web3.js'
import { AnchorProvider, BN, Wallet } from '@anchor-lang/core'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
import { PmAmmClient, type MarketAccount } from '@pm-amm/sdk'
import {
  ENABLE_15M_MIN_SOL, FAUCET_URL, HORIZONS, MIN_CREATE_REMAINING_SECS, MIN_DURATION_SECS, MIN_SOL_TO_CREATE,
  MUSDC_MINT, PM_AMM_PROGRAM_ID, PYTH_SOL_USD_ACCOUNT, PYTH_SOL_USD_FEED_ID, RESOLVE_GRACE_SECS, RPC_URL,
  type Horizon,
} from './config.js'
import { formatE4, readSolUsd, toE4, type PythPrint } from './pyth.js'
import { memoIx, type OpenRecord, type ResolveRecord } from './audit.js'

const MARKET_SIZE = 443
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const now = () => Math.floor(Date.now() / 1000)
const pad = (n: number) => String(n).padStart(2, '0')
export const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a)

/**
 * Deterministic market id per (horizon, window end): the box keeper and the serverless keeper can
 * both try to open a window, and only the first create lands (the PDA already exists for the second).
 */
export function marketIdFor(h: Horizon, endTs: number) {
  return 1_000_000_000_000 + Math.floor(endTs / 60) * 10 + (h.label === '1h' ? 2 : 1)
}

/** Market name, at most 64 bytes: "SOL ≥ $142.3150 · Dec 05 09:15 UTC · 15m". */
export function marketName(strikeE4: bigint, endTs: number, h: Horizon) {
  const d = new Date(endTs * 1000)
  const when = `${MONTHS[d.getUTCMonth()]} ${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
  const name = `SOL ≥ $${formatE4(strikeE4)} · ${when} · ${h.label}`
  if (Buffer.byteLength(name) > 64) throw new Error(`market name too long: ${name}`)
  return name
}

export const nameOf = (m: MarketAccount) => new TextDecoder().decode(Uint8Array.from(m.name as number[])).replace(/\0+$/, '')

/** Parse a Porps market name back into strike and horizon. Returns null for other markets. */
export function parseName(name: string): { strike: string; horizon: string } | null {
  const r = /^SOL ≥ \$(\d+\.\d{4}) · .+ · (\w+)$/.exec(name)
  return r ? { strike: r[1], horizon: r[2] } : null
}

/** YES wins iff the settle print is >= the strike (both compared at 4 decimals). */
export function winner(settleE4: bigint, strike: string): 'yes' | 'no' {
  const strikeE4 = BigInt(strike.replace('.', ''))
  return settleE4 >= strikeE4 ? 'yes' : 'no'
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
  /** Markets whose liquidity is already back (or that had nothing to claim), per process. */
  done = new Set<string>()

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

  async ownMarkets() {
    const ns = this.client.program.account as unknown as { market: { all(f: unknown[]): Promise<{ publicKey: PublicKey; account: unknown }[]> } }
    const all = await ns.market.all([
      { dataSize: MARKET_SIZE },
      { memcmp: { offset: 8, bytes: this.me.toBase58() } },
    ])
    return all.map((a) => ({ pda: a.publicKey as PublicKey, m: a.account as unknown as MarketAccount }))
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
  async createMarket(h: Horizon, endTs: number, print: PythPrint) {
    const strikeE4 = toE4(print.price, print.exponent)
    const name = marketName(strikeE4, endTs, h)
    const marketId = marketIdFor(h, endTs)
    const market = this.client.marketPda(marketId)
    const record: OpenRecord = {
      p: 'porps', v: 1, t: 'open', m: market.toBase58(), h: h.label,
      feed: PYTH_SOL_USD_ACCOUNT.toBase58(), fid: PYTH_SOL_USD_FEED_ID,
      px: print.price.toString(), ex: print.exponent, pt: print.publishTime, k: formatE4(strikeE4), end: endTs,
    }
    const ixs = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      await this.client.ix.initializeMarket({ authority: this.me, marketId, endTs, name, initialPriceBps: 5000 }),
      await this.client.ix.depositLiquidity({ signer: this.me, market, amount: new BN(h.liquidity * 1_000_000) }),
      memoIx(record, this.me),
    ]
    const sig = await this.send(ixs)
    this.ledger.markets[market.toBase58()] = { horizon: h.label, end: endTs, strike: record.k, open: sig }
    this.save()
    log(`created ${h.label} ${name} market=${market.toBase58()} sig=${sig}`)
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
    const settleE4 = toE4(print.price, print.exponent)
    const w = winner(settleE4, parsed.strike)
    const record: ResolveRecord = {
      p: 'porps', v: 1, t: 'resolve', m: pda.toBase58(),
      feed: PYTH_SOL_USD_ACCOUNT.toBase58(), fid: PYTH_SOL_USD_FEED_ID,
      px: print.price.toString(), ex: print.exponent, pt: print.publishTime,
      s: formatE4(settleE4), k: parsed.strike, end: m.endTs.toNumber(), w,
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
    const [markets, print] = await Promise.all([this.ownMarkets(), readSolUsd(this.conn)])
    const porps = markets.filter((x) => parseName(nameOf(x.m)))

    // 1. resolve expired markets
    for (const { pda, m } of porps) {
      const end = m.endTs.toNumber()
      if (m.resolved || end > t) continue
      if (print.publishTime >= end) await this.resolve(pda, m, print, false).catch((err) => log('resolve failed', pda.toBase58(), short(err)))
      else if (t - end > RESOLVE_GRACE_SECS) await this.resolve(pda, m, print, true).catch((err) => log('resolve failed', pda.toBase58(), short(err)))
    }
    // 2. recover liquidity from markets resolved in the last 3 hours
    for (const { pda, m } of porps) {
      if (!m.resolved || this.done.has(pda.toBase58()) || t - m.endTs.toNumber() > 3 * 3600) continue
      await this.recover(pda, m).catch((err) => log('recover failed', pda.toBase58(), short(err)))
    }
    // 3. open the current window for each horizon if it is missing
    if (t - print.publishTime > 120) { log(`pyth print is ${t - print.publishTime}s old, not opening markets`); return }
    const { sol } = await this.balances()
    for (const h of HORIZONS) {
      if (h.secs < 3600 && sol < ENABLE_15M_MIN_SOL) continue
      const end = Math.floor(t / h.secs) * h.secs + h.secs
      const remaining = end - t
      if (remaining < Math.max(MIN_DURATION_SECS, Math.min(MIN_CREATE_REMAINING_SECS, h.secs - 60))) continue
      const exists = porps.some(({ m }) => m.endTs.toNumber() === end && parseName(nameOf(m))?.horizon === h.label)
      if (exists) continue
      if (sol < MIN_SOL_TO_CREATE) { log(`low SOL (${sol}), not creating ${h.label}`); continue }
      await this.topUpUsdc(h.liquidity + 10)
      await this.createMarket(h, end, print).catch((err) => log('create failed', h.label, short(err)))
    }
  }
}

export function short(err: unknown) {
  const e = err as { message?: string; logs?: string[] }
  return (e?.message || String(err)).split('\n')[0] + (e?.logs ? ` | ${e.logs.slice(-3).join(' | ')}` : '')
}
