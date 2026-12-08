import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { WalletReadyState, type WalletName } from '@solana/wallet-adapter-base'
import { useAppState } from '../state'
import { COLLS } from '../lib/collateral'
import { exportBurner } from '../lib/burner'
import { addrUrl } from '../lib/config'
import { browseDeepLink, isMobileBrowser, sortWallets } from '../lib/wallets'
import { getWalletError, markExplicitBurner, readWalletChoice, setWalletError, subscribeWalletError } from '../lib/walletChoice'
import { Ico, num, short } from '../ui'

/** One-time grant button, shown only while this wallet can still get it. */
function grantLabel(f: { used: boolean; grant: number | null; available: boolean }) {
  if (f.used || f.grant == null) return null
  return f.available ? `Get your one-time ${f.grant} USDC` : null
}
const linkBtn = { padding: '10px 14px', fontSize: 12, cursor: 'pointer', textDecoration: 'none', textAlign: 'center' as const }

export function WalletMenu() {
  const { pubkey, mode, walletName, balances, balErr, loadBalances, fund, fundInfo, coll, setColl } = useAppState()
  const [copied, setCopied] = useState(false)
  const { wallets, wallet, select, connect, disconnect, connecting, connected } = useWallet()
  const walletErr = useSyncExternalStore(subscribeWalletError, getWalletError)
  const live = useRef({ wallet, connected, connecting, connect })
  live.current = { wallet, connected, connecting, connect }
  useEffect(() => { if (connected) setWalletError(null) }, [connected])
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState(false)
  if (!pubkey) return null
  const a = pubkey.toBase58()
  const listed = sortWallets(wallets).filter((w) => w.adapter.name !== 'Burner Wallet')
  const mobile = typeof navigator !== 'undefined' && isMobileBrowser()

  const isReady = (w: typeof listed[number]) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable
  const choose = (name: string) => {
    setWalletError(null)
    const w = listed.find((x) => x.adapter.name === name)
    if (!w) return
    if (!isReady(w)) {
      // Phantom / Solflare are not injected into a normal mobile browser: open the page inside the wallet's own browser.
      const kind = /^solflare$/i.test(name) ? 'solflare' : /^phantom$/i.test(name) ? 'phantom' : null
      if (kind && mobile) { location.href = browseDeepLink(kind); return }
      setWalletError(`${name} is not available in this browser. Install it, or open Porps inside the ${name} app.`)
      return
    }
    try {
      select(name as WalletName)
      setPick(false)
    } catch (e) {
      console.warn('select wallet', e)
      setWalletError('Could not select that wallet. Try again.')
      return
    }
    // select() normally triggers the provider's own connect. If nothing started after a moment, connect explicitly
    // (this also surfaces the wallet's error instead of silently staying on the burner).
    setTimeout(() => {
      const l = live.current
      if (l.connected || l.connecting || l.wallet?.adapter.name !== name) return
      l.connect().catch((e: Error) => setWalletError(/reject|cancel|denied/i.test(String(e?.message)) ? 'The wallet request was cancelled.' : `Wallet did not connect: ${e?.message || e}`))
    }, 2500)
  }
  const remembered = mode === 'burner' ? readWalletChoice() : null

  return (
    <span style={{ position: 'relative' }}>
      <span className="chip panel2" style={{ padding: '6px 12px', cursor: 'pointer' }} onClick={() => { setOpen(!open); if (open) setPick(false) }}>
        <Ico n="wallet" s={14} /> {walletName} <span className="num dim">{short(a, 4)}</span>
      </span>
      {open && (
        <div className="panel walletmenu">
          <div className="label">{mode === 'wallet' ? `${walletName} · connected · devnet` : 'Burner wallet · this browser · devnet'}</div>
          <a className="plink nu" href={addrUrl(a)} target="_blank" rel="noreferrer">{short(a, 8)} <Ico n="ext" s={10} /></a>
          <div className="kv"><span className="dim">USDC</span><span className="mono num">{balances ? num(balances.usdc, 2) : balErr ? '—' : '…'}</span></div>
          <div className="kv"><span className="dim">SOL</span><span className="mono num">{balances ? balances.sol.toFixed(4) : balErr ? '—' : '…'}</span></div>
          {balErr && !balances && <span className="footnote" style={{ fontSize: 12, cursor: 'pointer' }} onClick={() => loadBalances()}>Couldn't read your balance. Tap to retry.</span>}
          <div className="row gap8" role="radiogroup" aria-label="Trade with">
            {(['usdc', 'sol'] as const).map((k) => (
              <span key={k} role="radio" aria-checked={coll === k} className={`btn ${coll === k ? '' : 'ghost'} f1`} style={{ padding: '8px 10px', fontSize: 12, cursor: 'pointer' }} onClick={() => setColl(k)}>Trade with {COLLS[k].sym}</span>
            ))}
          </div>
          {grantLabel(fundInfo) && <span className="btn" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => { fund(); setOpen(false) }}>{grantLabel(fundInfo)}</span>}
          {!grantLabel(fundInfo) && <span className="footnote" style={{ fontSize: 12, lineHeight: '17px' }}>{fundInfo.used ? 'Your one-time welcome grant has been used.' : 'The welcome grant is not available right now.'} Get more devnet USDC from Circle, or devnet SOL from the Solana faucet, with this address:</span>}
          <span className="btn ghost" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => { navigator.clipboard.writeText(a).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }}>{copied ? 'Address copied' : 'Copy my address'}</span>
          <a className="btn" style={linkBtn} href={COLLS.usdc.faucet} target="_blank" rel="noreferrer">Get more USDC · faucet.circle.com <Ico n="ext" s={10} /></a>
          <a className="btn ghost" style={linkBtn} href={COLLS.sol.faucet} target="_blank" rel="noreferrer">Get devnet SOL · faucet.solana.com <Ico n="ext" s={10} /></a>
          {mode === 'burner' && (
            <span className="btn ghost" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => { navigator.clipboard.writeText(exportBurner() || ''); alert('Secret key copied. Devnet only, never send real funds.') }}>Copy secret key</span>
          )}
          {mode === 'wallet' ? (
            <span className="btn ghost" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => { markExplicitBurner(); disconnect(); setPick(false); setOpen(false) }}>Use the burner instead</span>
          ) : (
            <span className="btn ghost" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => setPick(!pick)}>
              {connecting ? 'Looking for wallets…' : pick ? 'Hide wallets' : 'Connect a wallet'}
            </span>
          )}
          {mode === 'burner' && remembered && !pick && (
            <span className="btn" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => choose(remembered)}>
              {connecting ? `Connecting ${remembered}…` : `Reconnect ${remembered}`}
            </span>
          )}
          {walletErr && mode === 'burner' && <span className="footnote" style={{ fontSize: 12, lineHeight: '17px', color: '#ff7a7a' }} role="alert">{walletErr}</span>}
          {pick && mode === 'burner' && (
            <div className="col gap8" style={{ marginTop: 4 }}>
              <div className="footnote" style={{ fontSize: 12, lineHeight: '17px' }}>
                Solflare, Phantom, and any other Solana wallet installed in this browser show up here. Android and Seeker use Mobile Wallet Adapter. Devnet only.
              </div>
              {listed.map((w) => {
                const ready = isReady(w)
                return (
                  <span
                    key={w.adapter.name}
                    className="btn ghost"
                    style={{ padding: '10px 14px', fontSize: 12, cursor: ready || mobile ? 'pointer' : 'default', opacity: ready || mobile ? 1 : 0.55, display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-start' }}
                    onClick={() => (ready || mobile) && choose(w.adapter.name)}
                  >
                    {w.adapter.icon ? <img src={w.adapter.icon} alt="" width={16} height={16} style={{ borderRadius: 4 }} /> : <Ico n="wallet" s={14} />}
                    {w.adapter.name}
                    {ready ? <span className="dim" style={{ marginLeft: 'auto', fontSize: 11 }}>Detected</span> : <span className="dim" style={{ marginLeft: 'auto', fontSize: 11 }}>{mobile ? 'Open' : 'Not installed'}</span>}
                  </span>
                )
              })}
              {mobile && (
                <>
                  <a className="btn" style={{ padding: '10px 14px', fontSize: 12, textAlign: 'center' }} href={browseDeepLink('solflare')}>Open in Solflare</a>
                  <a className="btn ghost" style={{ padding: '10px 14px', fontSize: 12, textAlign: 'center' }} href={browseDeepLink('phantom')}>Open in Phantom</a>
                </>
              )}
              {!listed.length && !mobile && (
                <div className="footnote" style={{ fontSize: 12, lineHeight: '17px' }}>
                  No wallet extension detected. Install Solflare or Phantom, or keep using the burner.
                </div>
              )}
            </div>
          )}
          {connected ? null : null}
        </div>
      )}
    </span>
  )
}
