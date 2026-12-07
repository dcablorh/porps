/**
 * Live Phoenix Eternal (Ellipsis Labs) mainnet perps mid/spread. Labeled mainnet.
 * Not used to settle Porps rounds — those use Pyth on devnet.
 */
import { useEffect, useState } from 'react'

export interface PhoenixBook {
  symbol: string
  mid: number
  bid: number | null
  ask: number | null
  spread: number | null
  spreadBps: number | null
  slot: number | null
}

export interface PhoenixQuote {
  venue: string
  cluster: 'mainnet'
  source: string
  label: string
  tradeUrl: string
  updatedAt: number
  books: Record<string, PhoenixBook>
}

export async function fetchPhoenix(): Promise<PhoenixQuote | null> {
  const r = await fetch('/api/phoenix')
  if (!r.ok) return null
  const j = await r.json()
  if (!j || j.error || !Array.isArray(j.books)) return null
  const books: Record<string, PhoenixBook> = {}
  for (const b of j.books) if (b?.symbol && Number.isFinite(b.mid)) books[b.symbol] = b
  return { ...j, books }
}

export function usePhoenix(ms = 15_000) {
  const [q, setQ] = useState<PhoenixQuote | null>(null)
  useEffect(() => {
    let on = true
    const load = () => { if (document.visibilityState !== 'hidden') fetchPhoenix().then((v) => on && v && setQ(v)).catch(() => {}) }
    load()
    const i = setInterval(load, ms)
    return () => { on = false; clearInterval(i) }
  }, [ms])
  return q
}
