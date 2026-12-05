import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Connection, type Keypair } from '@solana/web3.js'
import type { PmAmmClient, SwapDirection } from '@pm-amm/sdk'
import { addrUrl, HALT_SECS, POLL_MS, RPC_URL, txUrl } from './lib/config'
import { burnerClient, ensureFunded, exportBurner, getBalances, loadOrCreateBurner, readOnlyClient, type Balances } from './lib/burner'
import { fetchAudit, fetchHoldings, fetchPorpsMarkets, type AuditRecord, type Holding, type PorpsMarket } from './lib/markets'
import { readSolUsd, type PythPrint } from './lib/pyth'
import { marketState, minOutput, quoteSwap } from './lib/pm-amm-helpers'
import { Stats } from './Stats'

const conn = new Connection(RPC_URL, 'confirmed')
const STAKES = [5, 10, 25, 50]
const usd = (n: number, d = 2) => `$${n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`
const pct = (p: number) => `${Math.round(p * 100)}%`
const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`
const clock = (secs: number) => {
  if (secs <= 0) return '0:00'
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}
const utc = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16) + ' UTC'
function errText(e: unknown) {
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

function App() {
  const [tab, setTab] = useState<'trade' | 'stats'>(() => (location.hash === '#stats' ? 'stats' : 'trade'))
  const [kp, setKp] = useState<Keypair | null>(null)
  const [balances, setBalances] = useState<Balances | null>(null)
  const [markets, setMarkets] = useState<PorpsMarket[]>([])
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [print, setPrint] = useState<PythPrint | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [toast, setToast] = useState<{ text: string; sig?: string; bad?: boolean } | null>(null)
  const now = useNow()
  const ro = useMemo(() => readOnlyClient(conn), [])
  const client: PmAmmClient | null = useMemo(() => (kp ? burnerClient(conn, kp) : null), [kp])

  useEffect(() => { setKp(loadOrCreateBurner()) }, [])
  useEffect(() => { const f = () => setTab(location.hash === '#stats' ? 'stats' : 'trade'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])

  const refresh = useCallback(async () => {
    if (document.visibilityState === 'hidden') return
    try {
      const [ms, p] = await Promise.all([fetchPorpsMarkets(ro), readSolUsd(conn)])
      setMarkets(ms)
      setPrint(p)
      if (kp) {
        const [b, h] = await Promise.all([getBalances(conn, kp), fetchHoldings(conn, ro, kp.publicKey, ms.slice(0, 60))])
        setBalances(b)
        setHoldings(h)
      }
    } catch (e) { console.warn('refresh', e) }
  }, [kp, ro])

  useEffect(() => { refresh(); const i = setInterval(refresh, POLL_MS); return () => clearInterval(i) }, [refresh])

  // Fund the burner once on first load.
  const funded = useRef(false)
  useEffect(() => {
    if (!kp || !balances || funded.current) return
    funded.current = true
    if (balances.usdc >= 5 && balances.sol >= 0.004) return
    setStatus('Setting up your devnet play wallet…')
    ensureFunded(conn, kp, balances).then((n) => { setStatus(n); refresh() }).catch((e) => setStatus(errText(e)))
  }, [kp, balances, refresh])

  const live = useMemo(() => {
    const byH = new Map<string, PorpsMarket>()
    for (const m of [...markets].sort((a, b) => a.endTs - b.endTs)) {
      if (m.account.resolved || m.endTs <= now) continue
      if (!byH.has(m.horizon)) byH.set(m.horizon, m)
    }
    return ['15m', '1h'].map((h) => byH.get(h)).filter(Boolean) as PorpsMarket[]
  }, [markets, now])
  const settled = useMemo(() => markets.filter((m) => m.account.resolved).slice(0, 12), [markets])
  const awaiting = useMemo(() => markets.filter((m) => !m.account.resolved && m.endTs <= now), [markets, now])

  async function trade(m: PorpsMarket, side: 'up' | 'down', stake: number) {
    if (!client) return
    if (m.endTs - Math.floor(Date.now() / 1000) <= HALT_SECS) { setToast({ text: 'Trading is closed for this window.', bad: true }); return }
    const dir: SwapDirection = side === 'up' ? 'usdcToYes' : 'usdcToNo'
    try {
      setToast({ text: `Calling ${side.toUpperCase()}…` })
      const fresh = await client.fetchMarket(m.pda)
      if (!fresh) throw new Error('market not found')
      const q = quoteSwap(fresh, dir, stake * 1_000_000)
      const sig = await client.send.swap(m.pda, dir, stake * 1_000_000, minOutput(q))
      setToast({ text: `${side.toUpperCase()} for ${stake} mUSDC: ${(q.out / 1e6).toFixed(2)} shares, pays ${usd(q.out / 1e6)} if right`, sig })
      refresh()
    } catch (e) { setToast({ text: errText(e), bad: true }) }
  }

  async function claim(h: Holding) {
    if (!client) return
    try {
      setToast({ text: 'Claiming…' })
      const sig = await client.send.claimWinnings(h.market.pda)
      setToast({ text: 'Claimed to your wallet.', sig })
      refresh()
    } catch (e) { setToast({ text: errText(e), bad: true }) }
  }

  async function sell(h: Holding) {
    if (!client) return
    try {
      setToast({ text: 'Selling…' })
      const fresh = await client.fetchMarket(h.market.pda)
      if (!fresh) throw new Error('market not found')
      const dir: SwapDirection = h.yes > 0 ? 'yesToUsdc' : 'noToUsdc'
      const raw = Math.floor((h.yes > 0 ? h.yes : h.no) * 1e6)
      const q = quoteSwap(fresh, dir, raw)
      const sig = await client.send.swap(h.market.pda, dir, raw, minOutput(q))
      setToast({ text: `Sold for ${usd(q.out / 1e6)}`, sig })
      refresh()
    } catch (e) { setToast({ text: errText(e), bad: true }) }
  }

  return (
    <div className="page">
      <header className="top">
        <a className="logo" href="#">PORPS<span className="dot">●</span></a>
        <nav>
          <a className={tab === 'trade' ? 'on' : ''} href="#">Trade</a>
          <a className={tab === 'stats' ? 'on' : ''} href="#stats">Traction</a>
        </nav>
        <div className="ticker">
          <span className="muted">SOL/USD · Pyth</span>
          <b>{print ? usd(print.usd, 3) : '…'}</b>
        </div>
        <WalletChip kp={kp} balances={balances} onFund={async () => {
          if (!kp || !balances) return
          setStatus('Requesting devnet funds…')
          setStatus((await ensureFunded(conn, kp, balances).catch(errText)) || 'Your wallet is already funded.')
          refresh()
        }} />
      </header>
      {status && <div className="status">{status}</div>}

      {tab === 'stats' ? <Stats conn={conn} markets={markets} /> : (
        <main>
          <section className="hero">
            <h1>Call SOL up or down.</h1>
            <p>Every 15 minutes and every hour a new market opens at the live Pyth price. Buy UP or DOWN shares on a pm-AMM pool; each winning share pays 1 mUSDC when the window closes. Devnet play money, no wallet needed.</p>
          </section>

          <section className="cards">
            {live.length === 0 && <div className="card empty">The next window is opening. Markets appear here within a minute.</div>}
            {live.map((m) => <MarketCard key={m.pda.toBase58()} m={m} now={now} print={print} canTrade={!!client && (balances?.usdc ?? 0) > 0} onTrade={trade} />)}
          </section>

          <section>
            <h2>My positions</h2>
            {holdings.length === 0 ? <p className="muted">No positions yet. Pick a side above.</p> : (
              <div className="table">
                {holdings.map((h) => <PositionRow key={h.market.pda.toBase58()} h={h} now={now} onClaim={claim} onSell={sell} />)}
              </div>
            )}
          </section>

          <section>
            <h2>Recent results</h2>
            {awaiting.length > 0 && <p className="muted">{awaiting.length} window{awaiting.length > 1 ? 's' : ''} closed, waiting for the first Pyth print at or after close.</p>}
            <div className="table">
              {settled.map((m) => <ResultRow key={m.pda.toBase58()} m={m} />)}
            </div>
          </section>
        </main>
      )}

      {toast && (
        <div className={`toast ${toast.bad ? 'bad' : ''}`} onClick={() => setToast(null)}>
          {toast.text} {toast.sig && <a href={txUrl(toast.sig)} target="_blank" rel="noreferrer">View tx ↗</a>}
        </div>
      )}
      <footer>
        Solana devnet · mock USDC with no cash value · not financial advice. Markets run on the open <a href="https://predict-pm-amm.dev" target="_blank" rel="noreferrer">pm-AMM</a>; prices from <a href={addrUrl('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE')} target="_blank" rel="noreferrer">Pyth SOL/USD</a>.
      </footer>
    </div>
  )
}

function WalletChip({ kp, balances, onFund }: { kp: Keypair | null; balances: Balances | null; onFund: () => void }) {
  const [open, setOpen] = useState(false)
  if (!kp) return null
  const addr = kp.publicKey.toBase58()
  return (
    <div className="wallet">
      <button className="chip" onClick={() => setOpen(!open)}>
        <b>{balances ? balances.usdc.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '…'}</b> mUSDC
      </button>
      {open && (
        <div className="menu">
          <div className="muted">Play wallet (devnet, stored in this browser)</div>
          <a href={addrUrl(addr)} target="_blank" rel="noreferrer">{short(addr)} ↗</a>
          <div>{balances?.sol.toFixed(4)} SOL for fees</div>
          <button onClick={onFund}>Top up from faucet</button>
          <button className="ghost" onClick={() => { navigator.clipboard.writeText(exportBurner() || ''); alert('Secret key copied. Devnet only.') }}>Copy secret key</button>
        </div>
      )}
    </div>
  )
}

function MarketCard({ m, now, print, canTrade, onTrade }: { m: PorpsMarket; now: number; print: PythPrint | null; canTrade: boolean; onTrade: (m: PorpsMarket, s: 'up' | 'down', stake: number) => Promise<void> }) {
  const [stake, setStake] = useState(10)
  const [busy, setBusy] = useState(false)
  const st = marketState(m.account, now)
  const up = st.price
  const left = m.endTs - now
  const total = m.endTs - m.startTs
  const diff = print ? print.usd - m.strike : 0
  const quote = (dir: SwapDirection) => { try { return quoteSwap(m.account, dir, stake * 1e6, now).out / 1e6 } catch { return 0 } }
  const qUp = quote('usdcToYes'), qDown = quote('usdcToNo')
  const halted = left <= HALT_SECS
  const go = async (s: 'up' | 'down') => { setBusy(true); await onTrade(m, s, stake); setBusy(false) }
  return (
    <div className="card">
      <div className="row between">
        <span className="tag">{m.horizon === '1h' ? '1 HOUR' : '15 MIN'}</span>
        <span className="clock">{halted ? <span className="muted small">TRADING CLOSED · </span> : null}{clock(left)}</span>
      </div>
      <div className="bar"><div style={{ width: `${Math.min(100, ((total - left) / total) * 100)}%` }} /></div>
      <div className="q">Will SOL be at or above <b>{usd(m.strike, 4)}</b> at {utc(m.endTs)}?</div>
      <div className={`delta ${diff >= 0 ? 'pos' : 'neg'}`}>{print ? `${diff >= 0 ? '▲' : '▼'} ${usd(Math.abs(diff), 4)} vs strike` : ''}</div>
      <div className="odds">
        <div className="up" style={{ flexGrow: Math.max(up, 0.05) }}>UP {pct(up)}</div>
        <div className="down" style={{ flexGrow: Math.max(1 - up, 0.05) }}>DOWN {pct(1 - up)}</div>
      </div>
      <div className="stakes">
        {STAKES.map((s) => <button key={s} className={s === stake ? 'on' : ''} onClick={() => setStake(s)}>{s}</button>)}
        <span className="muted">mUSDC</span>
      </div>
      <div className="row gap">
        <button className="big up" disabled={!canTrade || busy || halted} onClick={() => go('up')}>UP<small>pays {usd(qUp)}</small></button>
        <button className="big down" disabled={!canTrade || busy || halted} onClick={() => go('down')}>DOWN<small>pays {usd(qDown)}</small></button>
      </div>
      <a className="muted small" href={addrUrl(m.pda.toBase58())} target="_blank" rel="noreferrer">market {short(m.pda.toBase58())} ↗</a>
    </div>
  )
}

function PositionRow({ h, now, onClaim, onSell }: { h: Holding; now: number; onClaim: (h: Holding) => void; onSell: (h: Holding) => void }) {
  const m = h.market
  const side = h.yes > 0 ? 'UP' : 'DOWN'
  const shares = h.yes > 0 ? h.yes : h.no
  const res = m.account.resolved
  const won = res && ((m.account.winningSide === 1 && h.yes > 0) || (m.account.winningSide === 2 && h.no > 0))
  const st = marketState(m.account, now)
  const mark = side === 'UP' ? st.price : 1 - st.price
  return (
    <div className="tr">
      <span className="tag">{m.horizon}</span>
      <span>{side} · {shares.toFixed(2)} sh</span>
      <span className="muted">≥ {usd(m.strike, 4)} at {utc(m.endTs)}</span>
      {res ? (won ? <button onClick={() => onClaim(h)}>Claim {usd(shares)}</button> : <span className="neg">Lost</span>)
        : m.endTs <= now ? <span className="muted">Settling…</span>
        : <><span>worth ~{usd(shares * mark)}</span><button className="ghost" onClick={() => onSell(h)}>Sell</button></>}
    </div>
  )
}

function ResultRow({ m }: { m: PorpsMarket }) {
  const [audit, setAudit] = useState<AuditRecord[] | null>(null)
  const r = audit?.find((a) => a.t === 'resolve')
  const o = audit?.find((a) => a.t === 'open')
  const up = m.account.winningSide === 1
  return (
    <div className="tr col">
      <div className="row between">
        <span><span className="tag">{m.horizon}</span> {utc(m.endTs)} · strike {usd(m.strike, 4)}</span>
        <span className={up ? 'pos' : 'neg'}>{up ? '▲ UP won' : '▼ DOWN won'}</span>
        <button className="ghost small" onClick={() => fetchAudit(conn, m.pda).then(setAudit)}>{audit ? 'Audit' : 'Show audit'}</button>
      </div>
      {audit && (
        <div className="audit">
          {o && <div>Open: Pyth print {usd(Number(o.px) * 10 ** o.ex, 4)} published {utc(o.pt)} → strike {o.k} · <a href={txUrl(o.sig)} target="_blank" rel="noreferrer">tx ↗</a></div>}
          {r && <div>Settle: Pyth print {r.s} published {new Date(r.pt * 1000).toISOString().slice(11, 19)} UTC (close {new Date(r.end * 1000).toISOString().slice(11, 19)}){r.stale ? ' · late print' : ''} → {r.w?.toUpperCase()} · <a href={txUrl(r.sig)} target="_blank" rel="noreferrer">tx ↗</a></div>}
          {!o && !r && <div className="muted">No audit memo found.</div>}
          <div className="muted">Feed {short(r?.feed || o?.feed || '')} · id {short(r?.fid || o?.fid || '')}</div>
        </div>
      )}
    </div>
  )
}

export function mount(el: HTMLElement) {
  createRoot(el).render(<StrictMode><App /></StrictMode>)
}
