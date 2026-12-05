import { useEffect, useState } from 'react'
import type { Connection } from '@solana/web3.js'
import type { PorpsMarket } from './lib/markets'
import { addrUrl, txUrl } from './lib/config'

interface StatsBody {
  updatedAt: number; builder: string; markets: number; users: number; trades: number; volume: number; fees: number
  marketsTraded: number; internalTrades: number; upShare: number
  days: { day: string; trades: number; volume: number; fees: number; users: number }[]
  recent: { sig: string; ts: number; trader: string; market: string; side: 'up' | 'down'; kind: 'buy' | 'sell'; usdc: number; fee: number }[]
}
const n = (v: number, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`

/** Traction from chain: users, trades, volume and fees on Porps markets (see api/stats.ts for how they are counted). */
export function Stats({ markets }: { conn: Connection; markets: PorpsMarket[] }) {
  const [s, setS] = useState<StatsBody | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const load = () => fetch('/api/stats').then((r) => r.json()).then((j) => (j.error ? setErr(j.error) : setS(j))).catch((e) => setErr(String(e)))
    load()
    const i = setInterval(load, 60_000)
    return () => clearInterval(i)
  }, [])
  const resolved = markets.filter((m) => m.account.resolved).length
  return (
    <main>
      <section className="hero">
        <h1>Traction</h1>
        <p>Counted from Solana devnet, not from our servers. Every Porps trade pays the 2% pm-AMM fee, half to the protocol and half to the Porps market creator, so the creator account's history lists every trade. Team test wallets are left out of the totals.</p>
      </section>
      {err && <div className="status">Stats are loading slowly from devnet: {err}</div>}
      <div className="stats">
        <div className="stat"><span className="muted">Traders</span><b>{s ? n(s.users) : '…'}</b></div>
        <div className="stat"><span className="muted">Trades</span><b>{s ? n(s.trades) : '…'}</b></div>
        <div className="stat"><span className="muted">Volume · mUSDC</span><b>{s ? n(s.volume, 2) : '…'}</b></div>
        <div className="stat"><span className="muted">Fees · mUSDC</span><b>{s ? n(s.fees, 2) : '…'}</b></div>
        <div className="stat"><span className="muted">Markets opened</span><b>{s ? n(s.markets) : markets.length}</b></div>
        <div className="stat"><span className="muted">Settled by Pyth</span><b>{n(resolved)}</b></div>
      </div>
      {s && s.days.length > 0 && (
        <section>
          <h2>By day (UTC)</h2>
          <div className="table">
            {s.days.map((d) => <div className="tr" key={d.day}><b>{d.day}</b><span>{n(d.users)} traders</span><span>{n(d.trades)} trades</span><span>{n(d.volume, 2)} mUSDC volume</span><span className="muted">{n(d.fees, 2)} fees</span></div>)}
          </div>
        </section>
      )}
      <section>
        <h2>Latest trades</h2>
        {s && s.recent.length === 0 && <p className="muted">No outside trades yet. Be the first.</p>}
        <div className="table">
          {s?.recent.map((t) => (
            <div className="tr" key={t.sig}>
              <span className="muted">{new Date(t.ts * 1000).toISOString().slice(5, 16).replace('T', ' ')} UTC</span>
              <a href={addrUrl(t.trader)} target="_blank" rel="noreferrer">{short(t.trader)}</a>
              <span className={t.side === 'up' ? 'pos' : 'neg'}>{t.kind === 'buy' ? 'bought' : 'sold'} {t.side === 'up' ? '▲ UP' : '▼ DOWN'}</span>
              <span>{n(t.usdc, 2)} mUSDC</span>
              <a href={txUrl(t.sig)} target="_blank" rel="noreferrer">tx ↗</a>
            </div>
          ))}
        </div>
      </section>
      {s && <p className="muted small">Updated {new Date(s.updatedAt * 1000).toISOString().slice(11, 19)} UTC · creator <a href={addrUrl(s.builder)} target="_blank" rel="noreferrer">{short(s.builder)}</a>{s.internalTrades ? ` · ${s.internalTrades} team test trades excluded` : ''}</p>}
    </main>
  )
}
