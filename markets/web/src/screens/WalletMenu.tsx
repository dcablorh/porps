import { useState } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { WalletReadyState } from '@solana/wallet-adapter-base'
import { useAppState } from '../state'
import { exportBurner } from '../lib/burner'
import { addrUrl } from '../lib/config'
import { browseDeepLink, isMobileBrowser, sortWallets } from '../lib/wallets'
import { Ico, num, short } from '../ui'

/** Honest button copy: never promise an amount the shared faucet might not give. */
function fundLabel(f: { capped: boolean; drip: number | null; dripAvailable: boolean }, usdc?: number) {
  const more = usdc != null && usdc >= 5
  if (f.capped && f.drip != null) return f.dripAvailable ? `Get ${f.drip} mUSDC (backup drip)` : 'Backup drip is empty, try later'
  return more ? 'Get more mUSDC' : 'Get play mUSDC'
}

export function WalletMenu() {
  const { pubkey, mode, walletName, balances, balErr, loadBalances, fund, fundInfo } = useAppState()
  const { wallets, select, disconnect, connecting, connected } = useWallet()
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState(false)
  if (!pubkey) return null
  const a = pubkey.toBase58()
  const listed = sortWallets(wallets).filter((w) => w.adapter.name !== 'Burner Wallet')
  const mobile = typeof navigator !== 'undefined' && isMobileBrowser()

  const choose = async (name: typeof listed[number]['adapter']['name']) => {
    try {
      select(name)
      setPick(false)
    } catch (e) {
      console.warn('select wallet', e)
    }
  }

  return (
    <span style={{ position: 'relative' }}>
      <span className="chip panel2" style={{ padding: '6px 12px', cursor: 'pointer' }} onClick={() => { setOpen(!open); if (open) setPick(false) }}>
        <Ico n="wallet" s={14} /> {walletName} <span className="num dim">{short(a, 4)}</span>
      </span>
      {open && (
        <div className="panel walletmenu">
          <div className="label">{mode === 'wallet' ? `${walletName} · connected · devnet` : 'Burner wallet · this browser · devnet'}</div>
          <a className="plink nu" href={addrUrl(a)} target="_blank" rel="noreferrer">{short(a, 8)} <Ico n="ext" s={10} /></a>
          <div className="kv"><span className="dim">mUSDC</span><span className="mono num">{balances ? num(balances.usdc, 2) : balErr ? '—' : '…'}</span></div>
          <div className="kv"><span className="dim">SOL for fees</span><span className="mono num">{balances ? balances.sol.toFixed(4) : balErr ? '—' : '…'}</span></div>
          {balErr && !balances && <span className="footnote" style={{ fontSize: 12, cursor: 'pointer' }} onClick={() => loadBalances()}>Couldn't read your balance. Tap to retry.</span>}
          <span className="btn" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => { fund(); setOpen(false) }}>{fundLabel(fundInfo, balances?.usdc)}</span>
          {mode === 'burner' && (
            <span className="btn ghost" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => { navigator.clipboard.writeText(exportBurner() || ''); alert('Secret key copied. Devnet only, never send real funds.') }}>Copy secret key</span>
          )}
          {mode === 'wallet' ? (
            <span className="btn ghost" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => { disconnect(); setPick(false); setOpen(false) }}>Use the burner instead</span>
          ) : (
            <span className="btn ghost" style={{ padding: '10px 14px', fontSize: 12, cursor: 'pointer' }} onClick={() => setPick(!pick)}>
              {connecting ? 'Looking for wallets…' : pick ? 'Hide wallets' : 'Connect a wallet'}
            </span>
          )}
          {pick && mode === 'burner' && (
            <div className="col gap8" style={{ marginTop: 4 }}>
              <div className="footnote" style={{ fontSize: 12, lineHeight: '17px' }}>
                Solflare, Phantom, and any other Solana wallet installed in this browser show up here. Android and Seeker use Mobile Wallet Adapter. Devnet only.
              </div>
              {listed.map((w) => {
                const ready = w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable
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
