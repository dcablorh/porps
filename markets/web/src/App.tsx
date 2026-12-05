import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AppProvider, useAppState } from './state'
import { exportBurner } from './lib/burner'
import { addrUrl, txUrl } from './lib/config'
import { Coin, Ico, num, short, useMedia } from './ui'
import { go, useRoute } from './router'
import { Landing } from './screens/Landing'
import { Markets } from './screens/Markets'
import { Trade } from './screens/Trade'
import { Positions } from './screens/Positions'
import { Receipt, ResolvedList } from './screens/Resolved'
import { StatsScreen } from './screens/Stats'

const TABS: [string, string, string][] = [['/markets', 'Markets', 'grid'], ['/positions', 'My positions', 'ticket'], ['/resolved', 'Resolved', 'check'], ['/stats', 'Stats', 'stats']]

function Wallet() {
  const { kp, balances, fund } = useAppState()
  const [open, setOpen] = useState(false)
  if (!kp) return null
  const a = kp.publicKey.toBase58()
  return (
    <span style={{ position: 'relative' }}>
      <span className="chip panel2" style={{ padding: '6px 12px', cursor: 'pointer' }} onClick={() => setOpen(!open)}><Ico n="wallet" s={14} /> Burner <span className="num dim">{short(a, 4)}</span></span>
      {open && (
        <div className="panel walletmenu">
          <div className="label">Burner wallet · this browser · devnet</div>
          <a className="plink nu" href={addrUrl(a)} target="_blank" rel="noreferrer">{short(a, 8)} <Ico n="ext" s={10} /></a>
          <div className="kv"><span className="dim">mUSDC</span><span className="mono num">{balances ? num(balances.usdc, 2) : '…'}</span></div>
          <div className="kv"><span className="dim">SOL for fees</span><span className="mono num">{balances ? balances.sol.toFixed(4) : '…'}</span></div>
          <span className="btn" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => { fund(); setOpen(false) }}>Get 1,000 mUSDC</span>
          <span className="btn ghost" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => { navigator.clipboard.writeText(exportBurner() || ''); alert('Secret key copied. Devnet only, never send real funds.') }}>Copy secret key</span>
        </div>
      )}
    </span>
  )
}

const Bal = ({ small }: { small?: boolean }) => {
  const { balances } = useAppState()
  return <span className="bal"><Coin size={small ? 24 : 26} label="$" cls="sky" /><span className="num">{balances ? num(balances.usdc, 2) : '…'}</span><small>mUSDC</small></span>
}

function Shell() {
  const m = useMedia()
  const { path, query } = useRoute()
  const { status, setStatus, toast, setToast } = useAppState()
  const seg = path.split('/').filter(Boolean)
  const active = seg[0] === 'trade' ? '/markets' : seg[0] === 'r' ? '/resolved' : `/${seg[0] || ''}`
  let screen
  if (!seg.length) screen = <Landing m={m} />
  else if (seg[0] === 'markets') screen = <Markets m={m} />
  else if (seg[0] === 'trade' && seg[1]) screen = <Trade pda={seg[1]} side={(query.get('side') as 'up' | 'down') || null} m={m} />
  else if (seg[0] === 'positions') screen = <Positions m={m} />
  else if (seg[0] === 'resolved') screen = <ResolvedList m={m} />
  else if (seg[0] === 'r' && seg[1]) screen = <Receipt pda={seg[1]} m={m} />
  else if (seg[0] === 'stats') screen = <StatsScreen m={m} />
  else screen = <Markets m={m} />
  const brand = <div className="brand" style={{ cursor: 'pointer', ...(m ? { padding: 0 } : {}) }} onClick={() => go('/')}><Coin size={m ? 30 : 32} /><b style={m ? { fontSize: 21 } : undefined}>PORPS</b></div>
  const banner = (status || toast) && (
    <div className="toasts">
      {status && <div className="panel2 toastx" onClick={() => setStatus(null)}>{status}</div>}
      {toast && <div className={`panel2 toastx ${toast.bad ? 'bad' : ''}`} onClick={() => setToast(null)}>{toast.text} {toast.sig && <a className="plink nu" href={txUrl(toast.sig)} target="_blank" rel="noreferrer">View tx <Ico n="ext" s={10} /></a>}</div>}
    </div>
  )
  if (m) return (
    <>
      <div className="wrap">
        <div className="row between">{brand}<Bal small /></div>
        <div className="row between"><span className="chip panel2"><span className="dot" />Devnet</span><Wallet /></div>
        {screen}
      </div>
      {seg.length > 0 && <div className="mtabs">{TABS.map(([p, l, ic]) => <div key={p} className={active === p ? 'on' : ''} onClick={() => go(p)}><Ico n={ic} s={18} />{l.replace('My ', '')}</div>)}</div>}
      {banner}
    </>
  )
  return (
    <div className="page">
      <div className="nav">
        {brand}
        <div className="navlinks">{TABS.map(([p, l]) => <a key={p} className={active === p ? 'on' : ''} style={{ cursor: 'pointer' }} onClick={() => go(p)}>{l}</a>)}</div>
        <div className="row gap8"><span className="chip panel2"><span className="dot" />Devnet</span><Bal /><Wallet /></div>
      </div>
      {screen}
      {banner}
    </div>
  )
}

export function mount(el: HTMLElement) {
  createRoot(el).render(<StrictMode><AppProvider><Shell /></AppProvider></StrictMode>)
}
