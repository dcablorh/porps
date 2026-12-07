/**
 * The player's own trade history, read from chain: every buy, sell and claim the burner signed,
 * with the USDC or SOL paid or received and the shares moved. Cached per signature in this browser.
 */
import type { Connection, ParsedTransactionWithMeta, PublicKey } from '@solana/web3.js'
import { COLLS } from './collateral'

export interface UserEvent { sig: string; ts: number; mint: string; usdc: number; shares: number }
const KEY = 'porps-history-v2'
const COLL_MINTS = Object.values(COLLS).map((c) => c.mint.toBase58())

function parse(sig: string, tx: ParsedTransactionWithMeta | null, owner: string): UserEvent[] {
  if (!tx?.meta || tx.meta.err) return []
  const pre = tx.meta.preTokenBalances || [], post = tx.meta.postTokenBalances || []
  const bal = (arr: typeof pre, mint: string) => arr.filter((x) => x.owner === owner && x.mint === mint).reduce((s, x) => s + Number(x.uiTokenAmount.uiAmount || 0), 0)
  const mints = new Set([...pre, ...post].filter((x) => x.owner === owner && !COLL_MINTS.includes(x.mint)).map((x) => x.mint))
  // Collateral moved in this tx (USDC, or wrapped SOL; native SOL legs are wrapped and unwrapped around the swap).
  let usdc = 0
  for (const m of COLL_MINTS) usdc += bal(post, m) - bal(pre, m)
  if (!usdc && tx.meta.preBalances && tx.meta.postBalances) {
    const i = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey.toBase58() === owner)
    if (i >= 0) usdc = (tx.meta.postBalances[i] - tx.meta.preBalances[i] + (i === 0 ? tx.meta.fee : 0)) / 1e9
  }
  const out: UserEvent[] = []
  for (const mint of mints) {
    const shares = bal(post, mint) - bal(pre, mint)
    if (Math.abs(shares) > 1e-9) out.push({ sig, ts: tx.blockTime || 0, mint, usdc, shares })
  }
  return out
}

export async function fetchUserHistory(conn: Connection, owner: PublicKey): Promise<UserEvent[]> {
  const o = owner.toBase58()
  let store: { owner: string; seen: string[]; events: UserEvent[] } = { owner: o, seen: [], events: [] }
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s?.owner === o) store = s } catch { /* fresh */ }
  const seen = new Set(store.seen)
  const sigs = await conn.getSignaturesForAddress(owner, { limit: 200 })
  const todo = sigs.filter((s) => !s.err && !seen.has(s.signature)).map((s) => s.signature)
  for (let i = 0; i < todo.length; i += 20) {
    const chunk = todo.slice(i, i + 20)
    const txs = await conn.getParsedTransactions(chunk, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' })
    txs.forEach((tx, j) => { if (tx) { store.events.push(...parse(chunk[j], tx, o)); seen.add(chunk[j]) } })
  }
  store.seen = [...seen]
  localStorage.setItem(KEY, JSON.stringify(store))
  return store.events
}
