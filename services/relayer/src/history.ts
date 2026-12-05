/**
 * Bet history indexer. Positions are closed on settle/refund (rent goes back to
 * the player), so finished bets only survive as program events. We index
 * PositionOpened / LuckyRevealed / PositionSettled / PositionRefunded from:
 *   - a startup backfill over the program's recent signatures,
 *   - a live logsSubscribe on the program,
 *   - the keeper's own settle transactions,
 * plus Position account snapshots from keeper scans (direction, strike, bounds).
 * Served at GET /v1/history?user=<address>. Optionally persisted to HISTORY_FILE.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Address, Signature } from '@solana/kit'
import { log } from './config'
import type { Rpc } from './rpc'
import {
  LUCKY_REVEALED_EVENT_DISCRIMINATOR,
  parseLuckyRevealedEvent,
  parsePositionOpenedEvent,
  parsePositionRefundedEvent,
  parsePositionSettledEvent,
  POSITION_OPENED_EVENT_DISCRIMINATOR,
  POSITION_REFUNDED_EVENT_DISCRIMINATOR,
  POSITION_SETTLED_EVENT_DISCRIMINATOR,
  SOLGO_PROGRAM_ADDRESS,
  type Position,
} from './porps'

export type HistoryStatus = 'OPEN' | 'WON' | 'LOST' | 'REFUNDED' | 'PENDING_REVEAL'
const STATUS: HistoryStatus[] = ['OPEN', 'WON', 'LOST', 'REFUNDED', 'PENDING_REVEAL']

export interface HistoryEntry {
  position: Address
  user?: Address
  mode?: number
  direction?: number
  assetIndex?: number
  stake?: string
  multiplier?: string
  strike?: string
  lower?: string
  upper?: string
  openPrice?: string
  openedAt?: number
  expiry?: number
  status: HistoryStatus
  payout?: string
  openSig?: string
  settleSig?: string
  settledAt?: number
  lucky?: { slot: string; tableIndex: number; strike: string; multiplier: string }
}

const startsWith = (a: Uint8Array, b: ArrayLike<number>) => {
  if (a.length < b.length) return false
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false
  return true
}

export class History {
  private entries = new Map<string, HistoryEntry>()
  private seenSigs = new Set<string>()
  /** Signatures already fetched that carried no PORPS events (avoids refetching on every refresh). */
  private checked = new Set<string>()
  private dirty = false

  constructor(private file?: string) {
    if (file && existsSync(file)) {
      try {
        const rows = JSON.parse(readFileSync(file, 'utf8')) as HistoryEntry[]
        for (const r of rows) this.entries.set(r.position, r)
        log('info', 'history loaded', { entries: rows.length, file })
      } catch (e) {
        log('warn', 'history file unreadable, starting empty', { file, error: String(e) })
      }
    }
    if (file) setInterval(() => this.flush(), 5_000).unref()
  }

  /** Net PLAY per wallet from settled bets (refunds excluded), ranked. Used by GET /v1/leaderboard. */
  leaderboard(sinceSecs = 0, limit = 50) {
    const by = new Map<string, { wallet: string; net: bigint; wins: number; losses: number; rounds: number }>()
    for (const e of this.entries.values()) {
      if (!e.user || (e.status !== 'WON' && e.status !== 'LOST') || (e.settledAt ?? 0) < sinceSecs) continue
      const r = by.get(e.user) ?? { wallet: e.user, net: 0n, wins: 0, losses: 0, rounds: 0 }
      r.net += BigInt(e.payout ?? '0') - BigInt(e.stake ?? '0')
      r.rounds++
      if (e.status === 'WON') r.wins++
      else r.losses++
      by.set(e.user, r)
    }
    return [...by.values()]
      .sort((a, b) => (a.net === b.net ? b.rounds - a.rounds : a.net > b.net ? -1 : 1))
      .slice(0, limit)
      .map((r) => ({ wallet: r.wallet, netLamports: r.net.toString(), wins: r.wins, losses: r.losses, rounds: r.rounds }))
  }

  private entry(position: Address): HistoryEntry {
    let e = this.entries.get(position)
    if (!e) {
      e = { position, status: 'OPEN' }
      this.entries.set(position, e)
    }
    this.dirty = true
    return e
  }

  /** Snapshot from a live Position account (keeper scans). */
  learnPosition(position: Address, d: Position) {
    const e = this.entry(position)
    Object.assign(e, {
      user: d.user,
      mode: d.mode,
      direction: d.direction,
      assetIndex: d.assetIndex,
      stake: d.stake.toString(),
      multiplier: d.multiplier.toString(),
      strike: d.strike.toString(),
      lower: d.lower.toString(),
      upper: d.upper.toString(),
      openPrice: d.openPrice.toString(),
      openedAt: Number(d.openedAt),
      expiry: Number(d.expiry),
    })
    if (e.status === 'OPEN' || e.status === 'PENDING_REVEAL') e.status = STATUS[d.status] ?? e.status
  }

  ingestLogs(signature: string, logs: readonly string[], blockTime?: number | null) {
    if (this.seenSigs.has(signature)) return
    this.seenSigs.add(signature)
    for (const line of logs) {
      if (!line.startsWith('Program data: ')) continue
      const data = new Uint8Array(Buffer.from(line.slice(14), 'base64'))
      try {
        if (startsWith(data, POSITION_OPENED_EVENT_DISCRIMINATOR)) {
          const ev = parsePositionOpenedEvent(data)
          const e = this.entry(ev.position)
          Object.assign(e, {
            user: ev.user,
            mode: ev.mode,
            stake: ev.stake.toString(),
            multiplier: e.multiplier ?? ev.multiplier.toString(),
            expiry: Number(ev.expiry),
            openSig: signature,
          })
          if (e.openedAt === undefined && blockTime) e.openedAt = blockTime
        } else if (startsWith(data, POSITION_SETTLED_EVENT_DISCRIMINATOR)) {
          const ev = parsePositionSettledEvent(data)
          const e = this.entry(ev.position)
          Object.assign(e, { status: ev.won ? 'WON' : 'LOST', payout: ev.payout.toString(), settleSig: signature })
          e.settledAt = blockTime ?? Math.floor(Date.now() / 1000)
        } else if (startsWith(data, POSITION_REFUNDED_EVENT_DISCRIMINATOR)) {
          const ev = parsePositionRefundedEvent(data)
          const e = this.entry(ev.position)
          Object.assign(e, { status: 'REFUNDED', payout: e.stake, settleSig: signature })
          e.settledAt = blockTime ?? Math.floor(Date.now() / 1000)
        } else if (startsWith(data, LUCKY_REVEALED_EVENT_DISCRIMINATOR)) {
          const ev = parseLuckyRevealedEvent(data)
          const e = this.entry(ev.position)
          e.lucky = {
            slot: ev.slot.toString(),
            tableIndex: ev.tableIndex,
            strike: ev.strike.toString(),
            multiplier: ev.multiplier.toString(),
          }
          e.strike = ev.strike.toString()
          e.multiplier = ev.multiplier.toString()
          if (e.status === 'PENDING_REVEAL') e.status = 'OPEN'
        }
      } catch {
        // event from another program version
      }
    }
  }

  forUser(user: Address, limit = 50): HistoryEntry[] {
    return [...this.entries.values()]
      .filter((e) => e.user === user)
      .sort((a, b) => (b.settledAt ?? b.openedAt ?? 0) - (a.settledAt ?? a.openedAt ?? 0))
      .slice(0, limit)
  }

  get size() {
    return this.entries.size
  }

  flush() {
    if (!this.file || !this.dirty) return
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, JSON.stringify([...this.entries.values()]))
    this.dirty = false
  }

  async ingestSignature(rpc: Rpc, sig: string) {
    if (this.seenSigs.has(sig) || this.checked.has(sig)) return
    const tx = await rpc
      .getTransaction(sig as Signature, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' })
      .send()
    // A null result is a lagging RPC node, not "no events": surface it so the caller retries.
    if (!tx) throw new Error(`transaction ${sig} not available yet`)
    if (tx.meta?.logMessages && !tx.meta.err) this.ingestLogs(sig, tx.meta.logMessages, tx.blockTime ? Number(tx.blockTime) : null)
    this.checked.add(sig)
  }

  /** Replay the program's recent transactions (oldest first). */
  async backfill(rpc: Rpc, limit = 300, budgetMs = Infinity) {
    const deadline = Date.now() + budgetMs
    const sigs = await rpc.getSignaturesForAddress(SOLGO_PROGRAM_ADDRESS, { limit, commitment: 'confirmed' }).send()
    // Small worker pool: faster cold starts, still gentle on public RPCs.
    const queue = [...sigs].reverse().filter((x) => !x.err)
    let timedOut = false
    const worker = async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        if (Date.now() > deadline) {
          timedOut = true
          return
        }
        // Public RPCs rate-limit bursts (429); retry a few times so a cold serverless instance converges.
        for (let attempt = 1; attempt <= 6; attempt++) {
          try {
            await this.ingestSignature(rpc, s.signature)
            break
          } catch (e) {
            log('debug', 'backfill tx failed', { sig: s.signature, attempt, error: String(e) })
            await new Promise((r) => setTimeout(r, 400 * attempt))
          }
        }
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()])
    if (timedOut) log('warn', 'history backfill hit its time budget; the rest is retried on the next refresh')
    log('info', 'history backfilled', { signatures: sigs.length, entries: this.entries.size })
  }

  /** Live program logs over websocket. Reconnects on failure. */
  async subscribe(rpcSubscriptions: import('./rpc').RpcSubscriptions) {
    for (;;) {
      try {
        const ac = new AbortController()
        const notifications = await rpcSubscriptions
          .logsNotifications({ mentions: [SOLGO_PROGRAM_ADDRESS] }, { commitment: 'confirmed' })
          .subscribe({ abortSignal: ac.signal })
        log('info', 'history subscribed to program logs')
        for await (const n of notifications) {
          if (!n.value.err) this.ingestLogs(n.value.signature, n.value.logs)
        }
      } catch (e) {
        log('warn', 'logs subscription dropped, reconnecting in 5s', { error: String(e) })
      }
      await new Promise((r) => setTimeout(r, 5_000))
    }
  }
}
