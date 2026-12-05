/**
 * Ghana-season leaderboard: pure aggregation + the on-chain scan (no React / storage imports,
 * so it runs under plain Node for checks). Source of truth = the program's own events:
 *   PositionOpened  (user, position, stake)  — emitted by every open_* tx
 *   PositionSettled (position, won, payout)  — emitted by settle_position (incl. unrevealed Lucky forfeits)
 * net P&L per wallet = Σ (payout − stake) over positions settled inside the season window.
 */
import type { Address, Signature } from '@solana/kit'
import { SOLGO_PROGRAM_ADDRESS } from '@project/anchor'
import { eventsForSignature, parsePorpsEvents } from './porps-events'

/** Season window start (unix secs). Override with EXPO_PUBLIC_SEASON_START (ISO date). */
export const GHANA_SEASON_START: number = (() => {
  const raw = process.env.EXPO_PUBLIC_SEASON_START // direct access so Expo inlines it
  const t = raw ? Date.parse(raw) : NaN
  return Math.floor((Number.isFinite(t) ? t : Date.UTC(2026, 10, 27)) / 1000)
})()

export interface LeaderCache {
  v: 1
  opened: Record<string, { user: string; stake: string }>
  settled: Record<string, { payout: string; won: boolean; time: number }>
  newestSig: string | null
  updatedAt: number
}
export const emptyLeaderCache = (): LeaderCache => ({ v: 1, opened: {}, settled: {}, newestSig: null, updatedAt: 0 })

export interface LeaderRow {
  wallet: string
  netLamports: bigint
  wins: number
  losses: number
  rounds: number
}

export function aggregate(cache: LeaderCache, seasonStart = GHANA_SEASON_START) {
  const by = new Map<string, LeaderRow>()
  let unmatched = 0
  for (const [position, s] of Object.entries(cache.settled)) {
    if (s.time < seasonStart) continue
    const o = cache.opened[position]
    if (!o) {
      unmatched++
      continue
    }
    const row = by.get(o.user) ?? { wallet: o.user, netLamports: 0n, wins: 0, losses: 0, rounds: 0 }
    const net = BigInt(s.payout) - BigInt(o.stake)
    row.netLamports += net
    row.rounds += 1
    if (net > 0n) row.wins += 1
    else if (net < 0n) row.losses += 1
    by.set(o.user, row)
  }
  const rows = [...by.values()].sort((a, b) => (a.netLamports === b.netLamports ? b.rounds - a.rounds : a.netLamports > b.netLamports ? -1 : 1))
  return { rows, unmatched }
}

type Rpc = {
  getSignaturesForAddress: (a: Address, c?: { limit?: number; before?: Signature; until?: Signature }) => { send: () => Promise<readonly { signature: Signature; err: unknown; blockTime: bigint | null }[]> }
  getTransaction: (s: Signature, c: { maxSupportedTransactionVersion: 0; encoding: 'json'; commitment?: 'confirmed' }) => { send: () => Promise<{ blockTime: bigint | null; meta: { logMessages?: readonly string[] | null } | null } | null> }
}

/** Incrementally scan program transactions newer than the cache cursor. Returns the updated cache. */
export async function scanProgram(rpc: Rpc, prev: LeaderCache, opts: { maxTx?: number; pageSize?: number; concurrency?: number } = {}): Promise<LeaderCache> {
  const maxTx = opts.maxTx ?? 300
  const pageSize = opts.pageSize ?? 100
  const concurrency = opts.concurrency ?? 4
  const cache: LeaderCache = JSON.parse(JSON.stringify(prev))
  const sigs: { signature: Signature; blockTime: number }[] = []
  let before: Signature | undefined
  while (sigs.length < maxTx) {
    const page = await rpc
      .getSignaturesForAddress(SOLGO_PROGRAM_ADDRESS, { limit: pageSize, before, until: (prev.newestSig as Signature | null) ?? undefined })
      .send()
    if (page.length === 0) break
    for (const s of page) if (!s.err) sigs.push({ signature: s.signature, blockTime: Number(s.blockTime ?? 0n) })
    before = page[page.length - 1].signature
    if (page.length < pageSize) break
  }
  if (sigs.length === 0) return { ...cache, updatedAt: Date.now() }
  const newest = (await rpc.getSignaturesForAddress(SOLGO_PROGRAM_ADDRESS, { limit: 1 }).send())[0]
  let i = 0
  async function worker() {
    while (i < sigs.length) {
      const s = sigs[i++]
      const tx = await rpc.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, encoding: 'json', commitment: 'confirmed' }).send()
      if (!tx) continue
      const time = Number(tx.blockTime ?? BigInt(s.blockTime))
      for (const e of parsePorpsEvents(tx.meta?.logMessages)) {
        if (e.kind === 'opened') cache.opened[e.data.position] = { user: e.data.user, stake: e.data.stake.toString() }
        if (e.kind === 'settled') cache.settled[e.data.position] = { payout: e.data.payout.toString(), won: e.data.won, time }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, sigs.length) }, worker))
  return { ...cache, newestSig: newest?.signature ?? prev.newestSig, updatedAt: Date.now() }
}

export { eventsForSignature }
