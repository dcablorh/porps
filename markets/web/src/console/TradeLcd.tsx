import { useMemo } from 'react'
import { useAppState } from '../state'
import { marketState, quoteSwap } from '../lib/pm-amm-helpers'
import type { PorpsMarket } from '../lib/markets'
import { HALT_SECS } from '../lib/config'
import { unit } from '../lib/collateral'
import { AssetIcon, clock, hms, Ring, RoundChart, tf, windowText, num } from '../ui'
import { go } from '../router'
import { LcdHead, Presets, StakeEditor, TfSeg, Tri } from './parts'
import { useStake } from './stake'

export interface TradeCalc {
  s: ReturnType<typeof marketState>; left: number; halted: boolean; stake: number; bal: number; shares: number; fee: number; avg: number; can: boolean
  qUp: number | null; qDown: number | null
}

export function useTradeCalc(x: PorpsMarket | undefined, side: 'up' | 'down' | null): TradeCalc | null {
  const { now, balances, client } = useAppState()
  const { stake } = useStake()
  return useMemo(() => {
    if (!x) return null
    const c = x.coll
    const s = marketState(x.account, now)
    const left = x.endTs - now
    const halted = left <= HALT_SECS || !!x.account.resolved
    const bal = c.key === 'sol' ? Math.max(0, (balances?.sol ?? 0) - 0.01) : (balances?.usdc ?? 0)
    const q = (sd: 'up' | 'down') => { if (!stake || halted) return null; try { return quoteSwap(x.account, sd === 'up' ? 'usdcToYes' : 'usdcToNo', Math.round(stake * unit(c)), now) } catch { return null } }
    const qu = q('up'), qd = q('down')
    const qq = side ? (side === 'up' ? qu : qd) : null
    const shares = qq ? qq.out / unit(c) : 0
    const fee = qq ? qq.fee / unit(c) : 0
    const avg = shares ? stake / shares : 0
    const can = !!client && !halted && !!side && stake > 0 && stake <= bal && !!qq
    return { s, left, halted, stake, bal, shares, fee, avg, can, qUp: qu ? qu.out / unit(c) : null, qDown: qd ? qd.out / unit(c) : null }
  }, [x, side, stake, now, balances, client])
}

export function TradeLcd({ x, side, calc, busy, hz }: { x: PorpsMarket; side: 'up' | 'down' | null; calc: TradeCalc; busy: boolean; hz?: string }) {
  const { now, prints, markets, allMarkets } = useAppState()
  const print = prints[x.asset.symbol]
  const c = x.coll
  const dp = c.dp
  const lead = print ? (print.usd >= x.strike ? 'up' : 'down') : null
  const strike = `$${num(x.strike, 2)}`
  // Timeframe seg on Trade switches to the live round of this asset at that horizon (same token).
  const switchHz = (h: string) => {
    const pool = (markets || allMarkets || []).filter((m) => !m.account.resolved && m.endTs > now && m.startTs <= now && m.asset.symbol === x.asset.symbol && m.horizon === h && m.coll.key === c.key).sort((a, b) => a.endTs - b.endTs)
    if (pool[0]) go(`/trade/${pool[0].pda.toBase58()}${side ? `?side=${side}` : ''}`)
  }
  void hz
  const spot = side === 'up' ? calc.s.price : 1 - calc.s.price
  const cls = calc.halted ? 'idle' : side === 'down' ? 'down' : side === 'up' ? '' : 'idle'
  return (
    <>
      <LcdHead />
      <div className="row between"><span className="con-title">Up / Down</span><TfSeg hz={x.horizon} setHz={switchHz} /></div>
      <div className="row between" style={{ marginTop: -2 }}>
        <span className="w con-net" style={{ gap: 5, letterSpacing: '.04em', cursor: 'pointer' }} onClick={() => go('/markets')}><AssetIcon a={x.asset} size={18} /><b style={{ color: '#312f27' }}>{x.asset.symbol} UP OR DOWN</b> · {tf(x.horizon)} · {windowText(x)}</span>
      </div>
      <div className="con-chart" style={{ height: 200, flex: 'none' }}>
        <div className="k"><small>{x.asset.symbol}/USD · PYTH</small><b>{print ? `$${num(print.usd, 2)}` : '…'}</b></div>
        <div className="r">
          {lead ? <span className={`con-tag lead-${lead}`}><Tri s={9} down={lead === 'down'} c={lead === 'down' ? '#fff' : 'currentColor'} /> {lead === 'up' ? 'Up' : 'Down'} leads</span> : null}
          <Ring size={40} left={calc.left} total={x.endTs - x.startTs} text={clock(calc.left)} color={calc.halted ? '#f34646' : undefined} />
        </div>
        <div className="plot"><RoundChart asset={x.asset} from={x.startTs} to={x.endTs} strike={x.strike} print={print} height={200} id="con-trade" padTop={70} labelSide="left" /></div>
      </div>
      {calc.halted ? (
        <div className="con-stake idle"><div><div className="l">Trading closed</div><div className="v" style={{ fontSize: 22 }}>{x.account.resolved ? 'Settled' : `Settles ${hms(x.endTs)} UTC`}</div></div><div style={{ textAlign: 'right' }}><div className="l">Strike</div><div className="v" style={{ fontSize: 22 }}>{strike}</div></div></div>
      ) : !side ? (
        <div className="con-stake idle">
          <div><div className="l">Stake · {num(calc.stake, dp)} {c.sym}</div><div className="v" style={{ fontSize: 22 }}>Pick a side</div></div>
          <div style={{ textAlign: 'right' }}><div className="l">Pays if <Tri s={9} /> / <Tri s={9} down c="#f34646" /></div><div className="v" style={{ fontSize: 22 }}>{calc.qUp != null ? num(calc.qUp, 2) : '…'} <span className="dim">/</span> <span className="red">{calc.qDown != null ? num(calc.qDown, 2) : '…'}</span></div></div>
          <div className="fee"><span>Up {calc.s.price.toFixed(2)} · Down {(1 - calc.s.price).toFixed(2)} per share</span><span>Fee · 2% from live quote</span></div>
        </div>
      ) : (
        <div className={`con-stake ${cls}`}>
          <div><div className="l">Stake · {num(calc.stake, dp)} {c.sym} · {side === 'up' ? 'Up' : 'Down'}</div><div className="v">{spot.toFixed(2)}<small>/ share</small></div></div>
          <div style={{ textAlign: 'right' }}><div className="l">Pays if {side === 'up' ? 'Up' : 'Down'}</div><div className="v pay">{num(calc.shares, 2)}<small>{c.sym}</small></div></div>
          <div className="fee"><span>Fee · 2% <b>{num(calc.fee, dp)} {c.sym}</b></span><span>Avg <b>{calc.avg ? calc.avg.toFixed(3) : '—'}</b></span></div>
        </div>
      )}
      <Presets disabled={calc.halted || busy} />
      <div className="con-foot">Pyth price decides · devnet USDC or SOL · devnet only{calc.stake > calc.bal ? <><br />Not enough {c.sym}</> : null}</div>
      {busy && side && (
        <div className="con-over"><div className="con-card">
          <div className="row between"><span className="l">Pending · devnet</span><span className="con-spin" /></div>
          <div className="row gap8" style={{ fontFamily: 'var(--font-display)', fontSize: 28, lineHeight: 1 }}><span className={`con-side ${side}`} style={{ height: 26, fontSize: 11 }}><Tri s={9} down={side === 'down'} /> {side === 'up' ? 'Up' : 'Down'}</span>{x.asset.symbol} {tf(x.horizon)}</div>
          <div className="row2"><span>Stake</span><span>{num(calc.stake, dp)} {c.sym}</span></div>
          <div className="row2"><span>Quoted shares</span><span>{num(calc.shares, 2)}</span></div>
          <div className="row2"><span>Fee · 2% (live quote)</span><span>{num(calc.fee, dp)} {c.sym}</span></div>
          <div style={{ height: 1, background: '#4a473e' }} />
          <div className="con-steps"><div className="ok"><i>✓</i>Quote from the pool</div><div className="now"><i />Wallet signing and confirming on devnet</div></div>
        </div></div>
      )}
      <StakeEditor />
    </>
  )
}
