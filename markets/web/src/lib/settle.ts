import { useEffect, useState } from 'react'
import type { Connection, PublicKey } from '@solana/web3.js'
import { fetchAudit, type AuditRecord } from './markets'

/** Resolve memo per market (close price, publish time), fetched once per page load. */
const cache = new Map<string, Promise<AuditRecord | null>>()
export function settleRecord(conn: Connection, market: PublicKey) {
  const k = market.toBase58()
  let p = cache.get(k)
  if (!p) { p = fetchAudit(conn, market).then((a) => a.find((r) => r.t === 'resolve') || null).catch(() => { cache.delete(k); return null }); cache.set(k, p) }
  return p
}
export function useSettle(conn: Connection, market: PublicKey, resolved: boolean) {
  const [r, setR] = useState<AuditRecord | null>(null)
  useEffect(() => { if (resolved) settleRecord(conn, market).then(setR) }, [market.toBase58(), resolved])
  return r
}
