import { useEffect, useState, type ReactNode } from 'react'
import { useAppState } from '../state'
import { AssetIcon, HORIZON_ORDER, Ico, num } from '../ui'
import { liveRounds } from '../lib/derive'
import { ASSETS } from '../lib/assets'
import { go, useRoute } from '../router'
import { WalletMenu } from '../screens/WalletMenu'
import { usePositions } from '../screens/Positions'
import { useStake } from './stake'

export const Tri = ({ s = 9, c = 'currentColor', down = false }: { s?: number; c?: string; down?: boolean }) => <Ico n={down ? 'down' : 'up'} s={s} c={c} />

export function LcdHead({ right }: { right?: ReactNode }) {
  const { coll, setColl } = useAppState()
  return (
    <div className="con-head">
      <span className="con-net"><span className="dot" />Solana devnet</span>
      <span className="row gap6" style={{ alignItems: 'center' }}>
        {right}
        <span className="con-tog" role="group" aria-label="Stake token">
          {(['usdc', 'sol'] as const).map((k) => <span key={k} className={coll === k ? 'on' : ''} role="radio" aria-checked={coll === k} style={{ cursor: 'pointer' }} onClick={() => setColl(k)}>{k === 'usdc' ? 'USDC' : 'SOL'}</span>)}
        </span>
      </span>
    </div>
  )
}

export function TfSeg({ hz, setHz, allowAll = false }: { hz: string; setHz: (h: string) => void; allowAll?: boolean }) {
  const opts = allowAll ? ['all', ...HORIZON_ORDER] : HORIZON_ORDER
  return <span className="con-seg">{opts.map((k) => <span key={k} className={hz === k ? 'on' : ''} style={{ cursor: 'pointer' }} onClick={() => setHz(allowAll && hz === k ? 'all' : k)}>{k === 'all' ? 'ALL' : k.toUpperCase()}</span>)}</span>
}

export function Modes({ on }: { on: 'markets' | 'positions' | 'resolved' }) {
  const claims = usePositions().filter((p) => p.kind === 'won').length
  return (
    <div className="con-modes">
      {([['markets', 'Markets'], ['positions', 'Positions'], ['resolved', 'Resolved']] as const).map(([k, l]) => (
        <span key={k} className={on === k ? 'on' : ''} style={{ cursor: 'pointer' }} onClick={() => go(`/${k}`)}>{l}{k === 'positions' && claims > 0 ? <i>{claims}</i> : null}</span>
      ))}
    </div>
  )
}

export function AssetChips({ asset, setAsset }: { asset: string; setAsset: (s: string) => void }) {
  return (
    <div className="con-assets">
      <span className={`all ${asset === 'all' ? 'on' : ''}`} style={{ cursor: 'pointer' }} onClick={() => setAsset('all')}>All</span>
      {ASSETS.map((a) => <span key={a.symbol} className={asset === a.symbol ? 'on' : ''} style={{ cursor: 'pointer' }} onClick={() => setAsset(a.symbol)}><AssetIcon a={a} size={18} />{a.symbol}</span>)}
    </div>
  )
}

/** Wallet access inside the LCD: the same wallet menu (burner, one-time grant, faucets, connect wallet). */
export const WalletChip = () => <span className="con-wallet"><WalletMenu /></span>

export function Presets({ disabled }: { disabled?: boolean }) {
  const { c } = useAppState()
  const { stake, setStake } = useStake()
  return <div className="con-presets">{c.stakes.map((v) => <span key={v} className={Math.abs(stake - v) < 1e-9 ? 'on' : ''} style={{ cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1 }} onClick={() => !disabled && setStake(v)}>{v}</span>)}</div>
}

/** Custom stake: tapping the readout opens this input (with Max). */
export function StakeEditor() {
  const { c, balances } = useAppState()
  const { stake, setStake, editing, setEditing } = useStake()
  const [v, setV] = useState(String(stake))
  useEffect(() => { if (editing) setV(String(stake)) }, [editing, stake])
  if (!editing) return null
  const bal = c.key === 'sol' ? Math.max(0, (balances?.sol ?? 0) - 0.01) : (balances?.usdc ?? 0)
  const n = Number(v)
  const ok = n > 0
  const done = () => { if (ok) setStake(n); setEditing(false) }
  return (
    <div className="con-over" onClick={() => setEditing(false)}>
      <div className="con-card" onClick={(e) => e.stopPropagation()}>
        <div className="row between"><span className="l">Custom stake · {c.sym}</span><span style={{ cursor: 'pointer' }} onClick={() => setEditing(false)}><Ico n="close" s={14} c="#fff" /></span></div>
        <div className="row gap8" style={{ alignItems: 'center', background: '#1b1d1c', border: '2px solid #0a0a08', borderRadius: 12, padding: '8px 12px' }}>
          <input autoFocus className="disp num" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value.replace(/[^0-9.]/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') done() }}
            style={{ fontSize: 34, lineHeight: 1, background: 'transparent', border: 0, color: '#fff', width: '100%', minWidth: 0, outline: 'none' }} />
          <span className="mono" style={{ fontSize: 13, color: '#9aa0a6' }}>{c.sym}</span>
          <span className="chip yellow" style={{ cursor: 'pointer' }} onClick={() => setV(String(Math.floor(bal * 10 ** c.dp) / 10 ** c.dp))}>Max</span>
        </div>
        <div className="row2"><span>Balance</span><span>{num(bal, c.dp)} {c.sym}</span></div>
        <button className="con-act claim" style={{ justifyContent: 'center', cursor: ok ? 'pointer' : 'not-allowed', border: 0 }} onClick={done}>Set stake</button>
      </div>
    </div>
  )
}

/** MENU overlay: mode picker with the stake token toggle and the wallet menu. */
export function MenuOverlay({ cursor, setCursor }: { cursor: number; setCursor: (n: number) => void }) {
  const { coll, setColl } = useAppState()
  const { path } = useRoute()
  const claims = usePositions().filter((p) => p.kind === 'won').length
  const { markets, now } = useAppState()
  const live = liveRounds(markets || [], now).length
  const opts = [
    { k: 'markets', l: 'Markets', r: `${live} live`, icon: 'grid' },
    { k: 'positions', l: 'Positions', r: claims ? `${claims} to claim` : '', icon: 'ticket' },
    { k: 'resolved', l: 'Resolved', r: 'Pyth receipts', icon: 'check' },
  ]
  const cur = path.split('/').filter(Boolean)[0]
  return (
    <div className="con-menu">
      {opts.map((o, i) => (
        <div key={o.k} className={`opt ${i === cursor ? 'on' : ''}`} style={{ cursor: 'pointer' }} onMouseEnter={() => setCursor(i)} onClick={() => go(`/${o.k}`)}>
          <span className="row gap8"><Ico n={o.icon} s={16} /> {o.l}</span><small>{o.r}{cur === o.k ? ' · here' : ''}</small>
        </div>
      ))}
      <div className="row between" style={{ marginTop: 10, alignItems: 'center' }}>
        <span className="label">Stake token</span>
        <span className="con-tog" role="group" aria-label="Stake token">
          {(['usdc', 'sol'] as const).map((k) => <span key={k} className={coll === k ? 'on' : ''} style={{ cursor: 'pointer' }} onClick={() => setColl(k)}>{k === 'usdc' ? 'USDC' : 'SOL'}</span>)}
        </span>
      </div>
      <div className="con-wallet-inline">
        <span className="label">Wallet · grant · faucets</span><WalletMenu />
      </div>
      <div className="footnote" style={{ fontSize: 12 }}>HOME goes back to the landing page. Your burner wallet stays in this browser.</div>
    </div>
  )
}
