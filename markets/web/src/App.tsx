import { useEffect, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AppProvider, useAppState } from './state'
import { WalletProviders } from './lib/wallets'
import { txUrl } from './lib/config'
import { WalletMenu } from './screens/WalletMenu'
import { Coin, Ico, num, short, useMedia } from './ui'
import { go, useRoute } from './router'
import { Landing } from './screens/Landing'
import { Markets } from './screens/Markets'
import { Trade } from './screens/Trade'
import { Positions } from './screens/Positions'
import { Receipt, ResolvedList } from './screens/Resolved'

const TABS: [string, string, string][] = [['/markets', 'Markets', 'grid'], ['/positions', 'My positions', 'ticket'], ['/resolved', 'Resolved', 'check']]

const Bal = ({ small }: { small?: boolean }) => {
  const { balances, balErr, loadBalances, coll, setColl, c } = useAppState()
  const v = balances ? (coll === 'sol' ? balances.sol : balances.usdc) : null
  // Tap the pill to switch the trading token (USDC <-> SOL); on a read error it retries instead.
  return <span className="bal" title={`Trading with ${c.sym}. Tap to switch.`} onClick={() => (balErr && !balances ? loadBalances() : setColl(coll === 'sol' ? 'usdc' : 'sol'))} style={{ cursor: 'pointer' }}><Coin size={small ? 24 : 26} label={coll === 'sol' ? '◎' : '$'} cls="sky" /><span className="num">{v != null ? num(v, coll === 'sol' ? 3 : 2) : balErr ? '—' : '…'}</span><small>{balErr && !balances ? 'tap to retry' : c.sym}</small></span>
}

function Shell() {
  const m = useMedia()
  const { path, query } = useRoute()
  const { status, setStatus, toast, setToast, pubkey } = useAppState()
  const pk = pubkey?.toBase58()
  const showToast = toast && (!toast.wallet || toast.wallet === pk)
  const showStatus = !!status
  useEffect(() => {
    if (!showToast && !showStatus) return
    const id = setTimeout(() => { setToast(null); setStatus(null) }, 5_000)
    return () => clearTimeout(id)
  }, [showToast, showStatus, toast, status, setToast, setStatus])
  const seg = path.split('/').filter(Boolean)
  const active = seg[0] === 'trade' ? '/markets' : seg[0] === 'r' ? '/resolved' : `/${seg[0] || ''}`
  let screen
  if (!seg.length) screen = <Landing m={m} />
  else if (seg[0] === 'markets') screen = <Markets m={m} />
  else if (seg[0] === 'trade' && seg[1]) screen = <Trade pda={seg[1]} side={(query.get('side') as 'up' | 'down') || null} m={m} />
  else if (seg[0] === 'positions') screen = <Positions m={m} />
  else if (seg[0] === 'resolved') screen = <ResolvedList m={m} />
  else if (seg[0] === 'r' && seg[1]) screen = <Receipt pda={seg[1]} m={m} />
  else screen = <Markets m={m} />
  const brand = <div className="brand" style={{ cursor: 'pointer', ...(m ? { padding: 0 } : {}) }} onClick={() => go('/')}><Coin size={m ? 30 : 32} /><b style={m ? { fontSize: 21 } : undefined}>PORPS</b></div>
  const banner = (showStatus || showToast) && (
    <div className="toasts">
      {showStatus && <div className="panel2 toastx" role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><span>{status}</span><span className="xbtn" style={{ cursor: 'pointer', marginLeft: 8 }} onClick={() => setStatus(null)} aria-label="Dismiss"><Ico n="close" s={12} /></span></div>}
      {showToast && <div className={`panel2 toastx ${toast!.bad ? 'bad' : ''}`} role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><span>{toast!.text} {toast!.sig && <a className="plink nu" href={txUrl(toast!.sig)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>View tx <Ico n="ext" s={10} /></a>}</span><span className="xbtn" style={{ cursor: 'pointer', marginLeft: 8 }} onClick={() => setToast(null)} aria-label="Dismiss"><Ico n="close" s={12} /></span></div>}
    </div>
  )
  if (m) return (
    <>
      <div className="wrap">
        <div className="row between">{brand}<Bal small /></div>
        <div className="row between"><span className="chip panel2"><span className="dot" />Devnet</span><WalletMenu /></div>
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
        <div className="row gap8"><span className="chip panel2"><span className="dot" />Devnet</span><Bal /><WalletMenu /></div>
      </div>
      {screen}
      {banner}
    </div>
  )
}

export function mount(el: HTMLElement) {
  createRoot(el).render(<StrictMode><WalletProviders><AppProvider><Shell /></AppProvider></WalletProviders></StrictMode>)
}
