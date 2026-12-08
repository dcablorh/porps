import { useEffect, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AppProvider, useAppState } from './state'
import { WalletProviders } from './lib/wallets'
import { txUrl } from './lib/config'
import { WalletMenu } from './screens/WalletMenu'
import { Coin, Ico, num, short, useMedia } from './ui'
import { go, useRoute } from './router'
import { Landing } from './screens/Landing'
import { ConsoleApp } from './console/ConsoleApp'

const TABS: [string, string, string][] = [['/markets', 'Markets', 'grid'], ['/positions', 'My positions', 'ticket'], ['/resolved', 'Resolved', 'check']]

const Bal = ({ small }: { small?: boolean }) => {
  const { balances, balErr, loadBalances, coll, setColl, c } = useAppState()
  const v = balances ? (coll === 'sol' ? balances.sol : balances.usdc) : null
  // Tap the pill to switch the trading token (USDC <-> SOL); on a read error it retries instead.
  return <span className="bal" title={`Trading with ${c.sym}. Tap to switch.`} onClick={() => (balErr && !balances ? loadBalances() : setColl(coll === 'sol' ? 'usdc' : 'sol'))} style={{ cursor: 'pointer' }}><Coin size={small ? 24 : 26} label={coll === 'sol' ? '◎' : '$'} cls="sky" /><span className="num">{v != null ? num(v, coll === 'sol' ? 3 : 2) : balErr ? '—' : '…'}</span><small>{balErr && !balances ? 'tap to retry' : c.sym}</small></span>
}

function Shell() {
  const m = useMedia()
  const { path } = useRoute()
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
  const screen = <Landing m={m} />
  const brand = <div className="brand" style={{ cursor: 'pointer', ...(m ? { padding: 0 } : {}) }} onClick={() => go('/')}><Coin size={m ? 30 : 32} /><b style={m ? { fontSize: 21 } : undefined}>PORPS</b></div>
  const banner = (showStatus || showToast) && (
    <div className="toasts">
      {showStatus && <div className="panel2 toastx" role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><span>{status}</span><span className="xbtn" style={{ cursor: 'pointer', marginLeft: 8 }} onClick={() => setStatus(null)} aria-label="Dismiss"><Ico n="close" s={12} /></span></div>}
      {showToast && <div className={`panel2 toastx ${toast!.bad ? 'bad' : ''}`} role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><span>{toast!.text} {toast!.sig && <a className="plink nu" href={txUrl(toast!.sig)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>View tx <Ico n="ext" s={10} /></a>}</span><span className="xbtn" style={{ cursor: 'pointer', marginLeft: 8 }} onClick={() => setToast(null)} aria-label="Dismiss"><Ico n="close" s={12} /></span></div>}
    </div>
  )
  const consoleRoute = seg.length > 0
  if (m) return (
    <>
      {consoleRoute ? <ConsoleApp /> : <div className="wrap"><div className="row between">{brand}<Bal small /></div><div className="row between"><span className="chip panel2"><span className="dot" />Devnet</span><WalletMenu /></div>{screen}</div>}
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
      {consoleRoute ? <ConsoleApp /> : screen}
      {banner}
    </div>
  )
}

export function mount(el: HTMLElement) {
  createRoot(el).render(<StrictMode><WalletProviders><AppProvider><Shell /></AppProvider></WalletProviders></StrictMode>)
}
