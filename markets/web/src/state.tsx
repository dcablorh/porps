import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PublicKey, type Keypair } from '@solana/web3.js'
import { useWallet } from '@solana/wallet-adapter-react'
import type { PmAmmClient, SwapDirection } from '@pm-amm/sdk'
import { HALT_SECS, POLL_MS, RPC_URL } from './lib/config'
import { PorpsConnection } from './lib/rpc'
import { burnerClient, ensureFunded, dripInfo, getBalances, loadOrCreateBurner, readOnlyClient, type Balances } from './lib/burner'
import { walletClient } from './lib/wallets'
import { fetchHoldings, fetchPorpsMarkets, type Holding, type PorpsMarket } from './lib/markets'
import { readPrints, type PythPrint } from './lib/pyth'
import { minOutput, quoteSwap } from './lib/pm-amm-helpers'
import { fetchUserHistory, type UserEvent } from './lib/user'

export const conn = new PorpsConnection(RPC_URL)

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
  const m = (e as { message?: string; name?: string })?.message || String(e)
  if (/WalletNotSelectedError|WalletNotConnectedError/.test(m) || (e as { name?: string })?.name === 'WalletNotSelectedError') {
    return 'Pick a wallet to continue, or keep using the burner.'
  }
  if (/WalletSignTransactionError|User rejected|rejected the request|cancelled|canceled/i.test(m)) {
    return 'Request was cancelled in the wallet.'
  }
  if (/6007|SlippageExceeded/.test(m)) return 'Price moved, try again.'
  if (/insufficient|0x1\b/.test(m)) return 'Not enough balance for that trade.'
  // Safari reports a failed RPC fetch as TypeError: Load failed (often rate-limit, CORS, or a dropped mobile connection).
  if (/Load failed|Failed to fetch|NetworkError|network request failed|fetch failed|ECONNRESET|aborted|upstream timeout|429|Too Many Requests|failed to get info about account/i.test(m)) {
    return "Couldn't reach Solana devnet. Check your connection and try again."
  }
  return m.split('\n')[0].slice(0, 160)
}

function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => { const i = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000); return () => clearInterval(i) }, [])
  return now
}

function useApp() {
  const { publicKey: extPk, connected, signTransaction, signAllTransactions, wallet } = useWallet()
  const [kp, setKp] = useState<Keypair | null>(null)
  const [balances, setBalances] = useState<Balances | null>(null)
  /** Balance read failed after retries (never leave the UI on "…"). */
  const [balErr, setBalErr] = useState(false)
  /** Shared pm-AMM faucet refused today; `drip` is what the Porps backup sends (from the server). */
  const [fundInfo, setFundInfo] = useState<{ capped: boolean; drip: number | null; dripAvailable: boolean }>({ capped: false, drip: null, dripAvailable: true })
  const [markets, setMarkets] = useState<PorpsMarket[] | null>(null)
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [history, setHistory] = useState<UserEvent[]>([])
  const [prints, setPrints] = useState<Record<string, PythPrint>>({})
  const [stats, setStats] = useState<Stats | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const now = useNow()
  const ro = useMemo(() => readOnlyClient(conn), [])

  useEffect(() => { setKp(loadOrCreateBurner()) }, [])

  const mode: 'wallet' | 'burner' = connected && extPk ? 'wallet' : 'burner'
  // Keypair.publicKey builds a NEW PublicKey on every access; key effects by the base58 string so they never re-fire per render.
  const pkStr = mode === 'wallet' ? extPk!.toBase58() : kp ? kp.publicKey.toBase58() : null
  const pubkey: PublicKey | null = useMemo(() => (pkStr ? new PublicKey(pkStr) : null), [pkStr])
  const walletName = mode === 'wallet' ? (wallet?.adapter.name || 'Wallet') : 'Burner'

  const client: PmAmmClient | null = useMemo(() => {
    if (mode === 'wallet' && extPk && signTransaction && signAllTransactions) {
      return walletClient(conn, { publicKey: extPk, signTransaction, signAllTransactions })
    }
    return kp ? burnerClient(conn, kp) : null
  }, [mode, extPk, signTransaction, signAllTransactions, kp])

  const refresh = useCallback(async () => {
    if (document.visibilityState === 'hidden' || tradingLock.current) return
    try {
      const [ms, p] = await Promise.all([fetchPorpsMarkets(ro), readPrints(conn)])
      setMarkets(ms)
      setPrints(p)
      if (pubkey) {
        setHoldings(await fetchHoldings(conn, ro, pubkey, ms.slice(0, 90)))
        fetchUserHistory(conn, pubkey).then(setHistory).catch(() => {})
      }
    } catch (e) { console.warn('refresh', e) }
  }, [pubkey, ro])
  useEffect(() => { refresh(); const i = setInterval(refresh, POLL_MS); return () => clearInterval(i) }, [refresh])

  // Balances load on their own so a slow markets scan can never leave the wallet on "…" or block the first claim.
  const loadBalances = useCallback(async () => {
    if (!pubkey) return null
    for (let i = 0; i < 3; i++) {
      try {
        const b = await getBalances(conn, pubkey)
        setBalances(b); setBalErr(false)
        return b
      } catch (e) { console.warn('balances', i, e); await new Promise((r) => setTimeout(r, 400 * 2 ** i)) }
    }
    setBalErr(true)
    return null
  }, [pubkey])
  useEffect(() => {
    setBalances(null); setBalErr(false)
    loadBalances()
    const i = setInterval(() => { if (document.visibilityState !== 'hidden' && !tradingLock.current) loadBalances() }, 8000)
    return () => clearInterval(i)
  }, [loadBalances])
  useEffect(() => { dripInfo().then((d) => d && setFundInfo((f) => ({ ...f, drip: d.usdc, dripAvailable: d.available }))) }, [])

  // Live Pyth prices tick faster than the market list.
  useEffect(() => { const i = setInterval(() => { if (document.visibilityState !== 'hidden' && !tradingLock.current) readPrints(conn).then(setPrints).catch(() => {}) }, 5000); return () => clearInterval(i) }, [])

  // Real traction numbers, and a keeper tick while someone has Porps open (the box keeper is the fallback).
  useEffect(() => {
    const load = () => fetch('/api/stats').then((r) => (r.ok ? r.json() : null)).then((s) => s && !s.error && setStats(s)).catch(() => {})
    const ping = () => { if (document.visibilityState !== 'hidden') fetch('/api/keeper', { method: 'POST' }).catch(() => {}) }
    load(); ping()
    const a = setInterval(load, 60_000), b = setInterval(ping, 60_000)
    return () => { clearInterval(a); clearInterval(b) }
  }, [])

  // Fund a new address once, as soon as its balance is known: the shared pm-AMM faucet, else the Porps backup drip.
  // Fee SOL is requested only when the wallet first trades (see needGas), so page views never spend sponsor SOL.
  const fundedFor = useRef<string | null>(null)
  const tradingLock = useRef(false)
  const applyFund = useCallback((r: Awaited<ReturnType<typeof ensureFunded>>) => {
    setFundInfo((f) => ({ ...f, capped: r.capped || f.capped }))
    return r.note
  }, [])
  useEffect(() => {
    if (!pubkey || !balances) return
    const id = pubkey.toBase58()
    if (fundedFor.current === id) return
    fundedFor.current = id
    if (balances.usdc >= 5) return
    setStatus(mode === 'burner' ? 'Setting up your devnet play wallet…' : `Requesting mock USDC for ${walletName}…`)
    ensureFunded(conn, pubkey, balances).then((r) => { setStatus(applyFund(r)); loadBalances(); refresh() }).catch((e) => setStatus(errText(e)))
  }, [pubkey, balances, refresh, mode, walletName, loadBalances, applyFund])

  /** The wallet-menu button. Works even if the balance has not loaded yet (reads it fresh). */
  const fund = useCallback(async () => {
    if (!pubkey) return
    setStatus('Getting play mUSDC…')
    try {
      const b = balances || (await loadBalances()) || { usdc: 0, sol: 0 }
      const r = await ensureFunded(conn, pubkey, { usdc: b.usdc, sol: b.sol }, true)
      setStatus(applyFund(r) || 'Your wallet is already funded.')
    } catch (e) { setStatus(errText(e)) }
    loadBalances(); refresh()
  }, [pubkey, balances, refresh, loadBalances, applyFund])

  /** Top up fee SOL once, right before the wallet's first transaction. */
  const needGas = useCallback(async () => {
    if (!pubkey) return
    const lamports = await conn.getBalance(pubkey).catch(() => 0)
    if (lamports >= 0.004 * 1e9) return
    setToast({ text: 'Getting a little devnet SOL for network fees…' })
    const note = await ensureFunded(conn, pubkey, { usdc: 1e9, sol: lamports / 1e9 }, true).then((r) => r.note).catch(errText)
    if ((await conn.getBalance(pubkey).catch(() => 0)) < 0.002 * 1e9) {
      throw new Error(note || (mode === 'wallet'
        ? 'This wallet needs a little devnet SOL for fees. Add some from a devnet faucet, then try again.'
        : 'Fee top-up unavailable right now'))
    }
  }, [pubkey, mode])

  const trade = useCallback(async (m: PorpsMarket, side: 'up' | 'down', stake: number) => {
    if (!client) return false
    if (m.endTs - Math.floor(Date.now() / 1000) <= HALT_SECS) { setToast({ text: 'Trading is closed for this round.', bad: true }); return false }
    const dir: SwapDirection = side === 'up' ? 'usdcToYes' : 'usdcToNo'
    tradingLock.current = true
    try {
      await needGas()
      setToast({ text: `Calling ${side === 'up' ? 'Up' : 'Down'}…` })
      const raw = Math.round(stake * 1e6)
      const run = async () => {
        const fresh = await client.fetchMarket(m.pda)
        if (!fresh) throw new Error('market not found')
        const q = quoteSwap(fresh, dir, raw)
        const sig = await client.send.swap(m.pda, dir, raw, minOutput(q))
        return { sig, q }
      }
      const { sig, q } = await Promise.race([
        run(),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('The trade is taking too long. Check your connection and try again.')), 45_000)),
      ])
      setToast({ text: `${side === 'up' ? 'Up' : 'Down'} for ${stake.toFixed(2)} mUSDC: ${(q.out / 1e6).toFixed(2)} shares, pays ${(q.out / 1e6).toFixed(2)} mUSDC if right`, sig })
      refresh(); loadBalances()
      return true
    } catch (e) { setToast({ text: errText(e), bad: true }); return false }
    finally { tradingLock.current = false }
  }, [client, refresh, needGas, loadBalances])

  const sell = useCallback(async (h: Holding) => {
    if (!client) return
    tradingLock.current = true
    try {
      await needGas()
      setToast({ text: 'Selling…' })
      const dir: SwapDirection = h.yes > 0 ? 'yesToUsdc' : 'noToUsdc'
      const raw = Math.floor((h.yes > 0 ? h.yes : h.no) * 1e6)
      const run = async () => {
        const fresh = await client.fetchMarket(h.market.pda)
        if (!fresh) throw new Error('market not found')
        const q = quoteSwap(fresh, dir, raw)
        const sig = await client.send.swap(h.market.pda, dir, raw, minOutput(q))
        return { sig, q }
      }
      const { sig, q } = await Promise.race([
        run(),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('The trade is taking too long. Check your connection and try again.')), 45_000)),
      ])
      setToast({ text: `Sold for ${(q.out / 1e6).toFixed(2)} mUSDC`, sig })
      refresh(); loadBalances()
    } catch (e) { setToast({ text: errText(e), bad: true }) }
    finally { tradingLock.current = false }
  }, [client, refresh, needGas, loadBalances])

  const claim = useCallback(async (hs: Holding[]) => {
    if (!client) return
    tradingLock.current = true
    try {
    for (const h of hs) {
      try {
        await needGas()
        setToast({ text: 'Claiming…' })
        const sig = await client.send.claimWinnings(h.market.pda)
        setToast({ text: 'Claimed to your wallet.', sig })
      } catch (e) { setToast({ text: errText(e), bad: true }) }
    }
    refresh(); loadBalances()
    } finally { tradingLock.current = false }
  }, [client, refresh, needGas, loadBalances])

  return { kp, pubkey, mode, walletName, client, ro, balances, balErr, loadBalances, fundInfo, markets, holdings, history, prints, stats, status, setStatus, toast, setToast, now, refresh, fund, trade, sell, claim }
}

export type AppState = ReturnType<typeof useApp>
const Ctx = createContext<AppState | null>(null)
export function AppProvider({ children }: { children: ReactNode }) {
  const s = useApp()
  return <Ctx.Provider value={s}>{children}</Ctx.Provider>
}
export const useAppState = () => useContext(Ctx)!
