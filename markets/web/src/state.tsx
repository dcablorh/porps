import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Connection, type Keypair } from '@solana/web3.js'
import type { PmAmmClient, SwapDirection } from '@pm-amm/sdk'
import { HALT_SECS, POLL_MS, RPC_URL } from './lib/config'
import { burnerClient, ensureFunded, getBalances, loadOrCreateBurner, readOnlyClient, type Balances } from './lib/burner'
import { fetchHoldings, fetchPorpsMarkets, type Holding, type PorpsMarket } from './lib/markets'
import { readPrints, type PythPrint } from './lib/pyth'
import { minOutput, quoteSwap } from './lib/pm-amm-helpers'
import { fetchUserHistory, type UserEvent } from './lib/user'

export const conn = new Connection(RPC_URL, 'confirmed')

export interface Stats {
  updatedAt: number; markets: number; users: number; trades: number; volume: number; fees: number; marketsTraded: number; internalTrades: number; upShare: number
  last24: { users: number; trades: number; volume: number; fees: number }
  days: { day: string; trades: number; volume: number; fees: number; users: number }[]
  byAsset: Record<string, Agg>; byHorizon: Record<string, Agg>; byMarket: Record<string, Agg>; marketsByAsset: Record<string, number>
  recent: { sig: string; ts: number; trader: string; market: string; side: 'up' | 'down'; kind: 'buy' | 'sell'; usdc: number; fee: number; asset: string; horizon: string }[]
}
export interface Agg { trades: number; volume: number; fees: number; users: number }
export interface Toast { text: string; sig?: string; bad?: boolean }

export function errText(e: unknown) {
  const m = (e as { message?: string })?.message || String(e)
  if (/6007|SlippageExceeded/.test(m)) return 'Price moved, try again.'
  if (/insufficient|0x1\b/.test(m)) return 'Not enough balance for that trade.'
  return m.split('\n')[0].slice(0, 160)
}

function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => { const i = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000); return () => clearInterval(i) }, [])
  return now
}

function useApp() {
  const [kp, setKp] = useState<Keypair | null>(null)
  const [balances, setBalances] = useState<Balances | null>(null)
  const [markets, setMarkets] = useState<PorpsMarket[] | null>(null)
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [history, setHistory] = useState<UserEvent[]>([])
  const [prints, setPrints] = useState<Record<string, PythPrint>>({})
  const [stats, setStats] = useState<Stats | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const now = useNow()
  const ro = useMemo(() => readOnlyClient(conn), [])
  const client: PmAmmClient | null = useMemo(() => (kp ? burnerClient(conn, kp) : null), [kp])

  useEffect(() => { setKp(loadOrCreateBurner()) }, [])

  const refresh = useCallback(async () => {
    if (document.visibilityState === 'hidden') return
    try {
      const [ms, p] = await Promise.all([fetchPorpsMarkets(ro), readPrints(conn)])
      setMarkets(ms)
      setPrints(p)
      if (kp) {
        const [b, h] = await Promise.all([getBalances(conn, kp), fetchHoldings(conn, ro, kp.publicKey, ms.slice(0, 90))])
        setBalances(b)
        setHoldings(h)
        fetchUserHistory(conn, kp.publicKey).then(setHistory).catch(() => {})
      }
    } catch (e) { console.warn('refresh', e) }
  }, [kp, ro])
  useEffect(() => { refresh(); const i = setInterval(refresh, POLL_MS); return () => clearInterval(i) }, [refresh])

  // Live Pyth prices tick faster than the market list.
  useEffect(() => { const i = setInterval(() => { if (document.visibilityState !== 'hidden') readPrints(conn).then(setPrints).catch(() => {}) }, 5000); return () => clearInterval(i) }, [])

  // Real traction numbers, and a keeper tick while someone has Porps open (the box keeper is the fallback).
  useEffect(() => {
    const load = () => fetch('/api/stats').then((r) => (r.ok ? r.json() : null)).then((s) => s && !s.error && setStats(s)).catch(() => {})
    const ping = () => { if (document.visibilityState !== 'hidden') fetch('/api/keeper', { method: 'POST' }).catch(() => {}) }
    load(); ping()
    const a = setInterval(load, 60_000), b = setInterval(ping, 60_000)
    return () => { clearInterval(a); clearInterval(b) }
  }, [])

  // Fund the burner once on first load with 1,000 mUSDC from the pm-AMM faucet. Fee SOL is requested
  // only when the wallet first trades (see needGas), so page views never spend sponsor SOL.
  const funded = useRef(false)
  useEffect(() => {
    if (!kp || !balances || funded.current) return
    funded.current = true
    if (balances.usdc >= 5) return
    setStatus('Setting up your devnet play wallet…')
    ensureFunded(conn, kp, balances).then((n) => { setStatus(n); refresh() }).catch((e) => setStatus(errText(e)))
  }, [kp, balances, refresh])

  const fund = useCallback(async () => {
    if (!kp || !balances) return
    setStatus('Requesting devnet funds…')
    setStatus((await ensureFunded(conn, kp, { usdc: 0, sol: balances.sol }, true).catch(errText)) || 'Your wallet is already funded.')
    refresh()
  }, [kp, balances, refresh])

  /** Top up fee SOL once, right before the wallet's first transaction. */
  const needGas = useCallback(async () => {
    if (!kp) return
    const lamports = await conn.getBalance(kp.publicKey).catch(() => 0)
    if (lamports >= 0.004 * 1e9) return
    setToast({ text: 'Getting a little devnet SOL for network fees…' })
    const note = await ensureFunded(conn, kp, { usdc: 1e9, sol: lamports / 1e9 }, true).catch(errText)
    if ((await conn.getBalance(kp.publicKey).catch(() => 0)) < 0.002 * 1e9) throw new Error(note || 'Fee top-up unavailable right now')
  }, [kp])

  const trade = useCallback(async (m: PorpsMarket, side: 'up' | 'down', stake: number) => {
    if (!client) return false
    if (m.endTs - Math.floor(Date.now() / 1000) <= HALT_SECS) { setToast({ text: 'Trading is closed for this round.', bad: true }); return false }
    const dir: SwapDirection = side === 'up' ? 'usdcToYes' : 'usdcToNo'
    try {
      await needGas()
      setToast({ text: `Calling ${side === 'up' ? 'Up' : 'Down'}…` })
      const fresh = await client.fetchMarket(m.pda)
      if (!fresh) throw new Error('market not found')
      const raw = Math.round(stake * 1e6)
      const q = quoteSwap(fresh, dir, raw)
      const sig = await client.send.swap(m.pda, dir, raw, minOutput(q))
      setToast({ text: `${side === 'up' ? 'Up' : 'Down'} for ${stake.toFixed(2)} mUSDC: ${(q.out / 1e6).toFixed(2)} shares, pays ${(q.out / 1e6).toFixed(2)} mUSDC if right`, sig })
      refresh()
      return true
    } catch (e) { setToast({ text: errText(e), bad: true }); return false }
  }, [client, refresh, needGas])

  const sell = useCallback(async (h: Holding) => {
    if (!client) return
    try {
      await needGas()
      setToast({ text: 'Selling…' })
      const fresh = await client.fetchMarket(h.market.pda)
      if (!fresh) throw new Error('market not found')
      const dir: SwapDirection = h.yes > 0 ? 'yesToUsdc' : 'noToUsdc'
      const raw = Math.floor((h.yes > 0 ? h.yes : h.no) * 1e6)
      const q = quoteSwap(fresh, dir, raw)
      const sig = await client.send.swap(h.market.pda, dir, raw, minOutput(q))
      setToast({ text: `Sold for ${(q.out / 1e6).toFixed(2)} mUSDC`, sig })
      refresh()
    } catch (e) { setToast({ text: errText(e), bad: true }) }
  }, [client, refresh, needGas])

  const claim = useCallback(async (hs: Holding[]) => {
    if (!client) return
    for (const h of hs) {
      try {
        await needGas()
        setToast({ text: 'Claiming…' })
        const sig = await client.send.claimWinnings(h.market.pda)
        setToast({ text: 'Claimed to your wallet.', sig })
      } catch (e) { setToast({ text: errText(e), bad: true }) }
    }
    refresh()
  }, [client, refresh, needGas])

  return { kp, client, ro, balances, markets, holdings, history, prints, stats, status, setStatus, toast, setToast, now, refresh, fund, trade, sell, claim }
}

export type AppState = ReturnType<typeof useApp>
const Ctx = createContext<AppState | null>(null)
export function AppProvider({ children }: { children: ReactNode }) {
  const s = useApp()
  return <Ctx.Provider value={s}>{children}</Ctx.Provider>
}
export const useAppState = () => useContext(Ctx)!
