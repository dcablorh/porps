import { useEffect, useMemo, useState } from 'react'
import { useAppState } from '../state'
import { marketState, quoteSwap } from '../lib/pm-amm-helpers'
import type { PorpsMarket } from '../lib/markets'
import { HALT_SECS } from '../lib/config'
import { poolValue } from '../lib/derive'
import { AddrLink, AssetIcon, clock, Foot, hms, Ico, Lead, num, OddsRow, Ring, RoundChart, TF, tf, windowText, roundId } from '../ui'
import { go } from '../router'
import { PhoenixLine } from './Markets'
import { unit } from '../lib/collateral'


/** The trade ticket: real quote from the pool (2% fee on the collateral leg, price impact vs the current price). */
export function Ticket({ x, initialSide, compact = false, onClose }: { x: PorpsMarket; initialSide: 'up' | 'down'; compact?: boolean; onClose: () => void }) {
  const { now, prints, balances, trade, client, mode, walletName } = useAppState()
  const [side, setSide] = useState(initialSide)
  const c = x.coll
  const PRESETS = c.stakes
  const [amt, setAmt] = useState(String(c.stakes[1]))
  const [busy, setBusy] = useState(false)
  useEffect(() => setSide(initialSide), [initialSide])
  const s = marketState(x.account, now)
  const left = x.endTs - now
  const halted = left <= HALT_SECS
  const print = prints[x.asset.symbol]
  const stake = Math.max(0, Number(amt) || 0)
  // SOL stakes keep 0.01 SOL back for fees and account rent.
  const bal = c.key === 'sol' ? Math.max(0, (balances?.sol ?? 0) - 0.01) : (balances?.usdc ?? 0)
  const q = useMemo(() => {
    if (!stake || halted) return null
    try { return quoteSwap(x.account, side === 'up' ? 'usdcToYes' : 'usdcToNo', Math.round(stake * unit(c)), now) } catch { return null }
  }, [x.account, side, stake, now, halted])
  const spot = side === 'up' ? s.price : 1 - s.price
  const shares = q ? q.out / unit(c) : 0
  const fee = q ? q.fee / unit(c) : 0
  const avg = shares ? stake / shares : 0
  const impact = shares && spot ? ((stake - fee) / shares) / spot - 1 : 0
  const strike = `$${num(x.strike, 2)}`
  const can = !!client && !halted && stake > 0 && stake <= bal && !!q && !busy
  const confirm = async () => { setBusy(true); const ok = await trade(x, side, stake); setBusy(false); if (ok) onClose() }
  const pk = (k: 'up' | 'down') => {
    const p = k === 'up' ? s.price : 1 - s.price
    const on = side === k
    return (
      <div className={`side ${k} ${on ? 'on' : ''}`} style={{ cursor: 'pointer' }} onClick={() => setSide(k)}>
        <div className="row between"><span className="row gap8 disp" style={{ fontSize: 22 }}><Ico n={k} s={18} /> {k === 'up' ? 'Up' : 'Down'}</span>
          {on && (compact ? <span style={{ width: 24, height: 24, borderRadius: '50%', background: '#312f27', display: 'grid', placeItems: 'center' }}><Ico n="check" s={12} c={k === 'up' ? '#ffc500' : '#f34646'} /></span>
            : <span className="ribbon matcha" style={{ borderColor: 'rgba(6,17,11,.25)', background: '#312f27', color: k === 'up' ? '#ffc500' : '#f34646' }}><Ico n="check" s={10} c={k === 'up' ? '#ffc500' : '#f34646'} /> Picked</span>)}</div>
        <div className="row" style={{ alignItems: 'baseline', gap: 6, marginTop: 10 }}><span className="disp num" style={{ fontSize: 30, lineHeight: 1 }}>{p.toFixed(2)}</span><span className="mono" style={{ fontSize: 12, opacity: 0.75 }}>{compact ? '/ share' : 'USDC / share'}</span></div>
        <div className="sline">{k === 'up' ? `Pays if ${x.asset.symbol} ends at or above ${strike}` : `Pays if ${x.asset.symbol} ends below ${strike}`}</div>
      </div>
    )
  }
  return (
    <>
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div className="col gap6">
          <span className="kicker num">{compact ? `${tf(x.horizon)} · closes in ${clock(left)} · ${x.asset.symbol} ${print ? `$${num(print.usd, 2)}` : ''}` : `${x.asset.symbol} · ${tf(x.horizon)} · ${windowText(x)} · closes in ${clock(left)}`}</span>
          <div className="disp" style={{ fontSize: compact ? 26 : 28, lineHeight: 1 }}>Make the call</div>
        </div>
        <span className="xbtn" style={{ cursor: 'pointer' }} onClick={onClose}><Ico n="close" s={16} /></span>
      </div>
      <div className="sides">{pk('up')}{pk('down')}</div>
      <div className="col gap10">
        <div className="row between"><span className="label">Amount</span><span className="footnote num" style={{ fontSize: 13 }}>Balance {num(bal, 2)} {x.coll.sym}</span></div>
        <div className="amount">
          <input className="disp num" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ''))} style={{ fontSize: 34, lineHeight: 1, background: 'transparent', border: 0, color: 'inherit', width: '100%', minWidth: 0, outline: 'none' }} />
          <span className="mono dim" style={{ fontSize: 14, letterSpacing: '.04em', marginLeft: 8, marginTop: 6 }}>{x.coll.sym}</span>
          <span className="chip panel2" style={{ alignSelf: 'center', cursor: 'pointer', marginLeft: 12 }} onClick={() => setAmt(String(Math.floor(bal * 100) / 100))}>Max</span>
        </div>
        <div className="presets">{PRESETS.map((v) => <span key={v} className={stake === v ? 'on' : ''} style={{ cursor: 'pointer' }} onClick={() => setAmt(String(v))}>{v}</span>)}</div>
      </div>
      <div className="preview">
        <div className="prow"><span className="label">Shares</span><span className="mono num">{num(shares, 2)}</span></div>
        <div className="prow"><span className="label">Avg price</span><span className="mono num">{avg ? avg.toFixed(3) : '—'} <span className="dim">{x.coll.sym}</span></span></div>
        <div className="prow"><span className="label">Price impact</span><span className="mono num">{q ? `${num(Math.max(impact, 0) * 100, 1)}%` : '—'}</span></div>
        <div className="prow"><span className="label">Fee · 2%</span><span className="col gap4" style={{ alignItems: 'flex-end' }}><span className="mono num">{num(fee, 2)} <span className="dim">{x.coll.sym}</span></span><span className="footnote" style={{ fontSize: 12 }}>From the live pool quote</span></span></div>
        <div className="hair" style={{ margin: '4px 0' }} />
        <div className="row between" style={{ alignItems: 'flex-end' }}>
          <div className="col gap4"><span className="label" style={{ color: 'var(--color-lcd-text)' }}>Payout if correct</span><span className="footnote" style={{ fontSize: 12 }}>1.00 {x.coll.sym} per share</span></div>
          <span className="row" style={{ alignItems: 'baseline', gap: 6 }}><span className={`disp num ${side === 'up' ? 'green glow-g' : 'red glow-r'}`} style={{ fontSize: compact ? 32 : 36, lineHeight: 1 }}>{num(shares, 2)}</span><span className={`mono ${side === 'up' ? 'green' : 'red'}`} style={{ fontSize: 13 }}>{x.coll.sym}</span></span>
        </div>
        <div className="footnote" style={{ fontSize: 12, lineHeight: '17px' }}>{side === 'up' ? `If ${x.asset.symbol} ends below ${strike}, Up shares pay 0.` : `If ${x.asset.symbol} ends at or above ${strike}, Down shares pay 0.`}</div>
      </div>
      <div className="confirm" style={{ cursor: can ? 'pointer' : 'not-allowed', opacity: can ? 1 : 0.5, ...(side === 'down' ? { background: 'var(--color-down)' } : {}) }} onClick={() => can && confirm()}>
        {halted ? 'Trading closed for this round' : busy ? 'Signing…' : stake > bal ? `Not enough ${x.coll.sym}` : <><Ico n={side} s={15} /> Confirm {side === 'up' ? 'Up' : 'Down'} <span style={{ opacity: 0.55 }}>·</span> <span className="num">{num(stake, 2)} <span style={{ textTransform: 'none' }}>{x.coll.sym}</span></span></>}
      </div>
      <div className="row gap8 footnote" style={{ fontSize: 12, lineHeight: '17px', justifyContent: 'center', textAlign: 'center' }}><Ico n="wallet" s={13} /> {compact ? `${walletName} signs on devnet · no cash value` : mode === 'wallet' ? `${walletName} signs this trade on devnet. Devnet USDC or SOL, no cash value.` : 'Your burner wallet signs on devnet. Devnet USDC or SOL, no cash value.'}</div>
    </>
  )
}

export function Trade({ pda, side, m }: { pda: string; side: 'up' | 'down' | null; m: boolean }) {
  const { markets, allMarkets, now, prints, stats } = useAppState()
  const x = (allMarkets || markets)?.find((k) => k.pda.toBase58() === pda)
  const [sheet, setSheet] = useState<'up' | 'down' | null>(side)
  useEffect(() => setSheet(side), [side])
  if (!markets) return <div className="panel footnote" style={{ padding: 24, marginTop: 24 }}>Reading the round from Solana devnet…</div>
  if (!x) return <div className="panel footnote" style={{ padding: 24, marginTop: 24 }}>Round not found. <a className="plink" onClick={() => go('/markets')}>Back to markets</a></div>
  if (x.account.resolved) { go(`/r/${pda}`); return null }
  const s = marketState(x.account, now)
  const left = x.endTs - now, total = x.endTs - x.startTs
  const print = prints[x.asset.symbol]
  const gap = print ? print.usd - x.strike : 0
  const st = stats?.byMarket?.[pda]
  const strike = `$${num(x.strike, 2)}`
  const detail = (
    <div className="plate detail">
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div className="col gap10">
          <div className="row gap8"><AssetIcon a={x.asset} size={24} /><TF h={x.horizon} /><span className="pill win"><span className="dot" style={{ background: '#312f27', boxShadow: 'none', width: 6, height: 6 }} />{left > 0 ? 'Live' : 'Settling'}</span></div>
          <div className="disp" style={{ fontSize: m ? 28 : 40, lineHeight: 1 }}>{x.asset.symbol} up or down</div>
          <div className="mono dim num" style={{ fontSize: m ? 12 : 14, letterSpacing: '.04em' }}>{windowText(x)} · ROUND {roundId(x)} · settles on Pyth {x.asset.symbol}/USD at {hms(x.endTs)}</div>
        </div>
        <div className="col" style={{ alignItems: 'center', gap: 4 }}><Ring size={m ? 64 : 84} left={left} total={total} text={clock(left)} /><span className="label">Round closes</span></div>
      </div>
      <div className="facts">
        <div className="panel2 fact col gap6"><span className="label">Strike · Pyth open</span><span className="disp num" style={{ fontSize: 26, lineHeight: 1 }}>${num(x.strike, x.asset.dp)}</span></div>
        <div className="panel2 fact col gap6"><span className="label">{x.asset.symbol} now</span><span className="disp num glow-gs" style={{ fontSize: 26, lineHeight: 1 }}>{print ? `$${num(print.usd, 2)}` : '…'}</span></div>
        <div className="panel2 fact col gap6"><span className="label">Gap to strike</span><span className={`disp num row gap6 ${gap >= 0 ? 'green' : 'red'}`} style={{ fontSize: 26, lineHeight: 1 }}><Ico n={gap >= 0 ? 'up' : 'down'} s={14} />{num(Math.abs(gap), 2)}</span></div>
        <div className="panel2 fact col gap6"><span className="label">Volume · <span className="nu">{x.coll.sym}</span></span><span className="disp num" style={{ fontSize: 26, lineHeight: 1 }}>{num(st?.volume ?? 0, 2)}</span></div>
      </div>
      <PhoenixLine symbol={x.asset.symbol} />
      <div style={{ position: 'relative' }}>
        <RoundChart asset={x.asset} from={x.startTs} to={x.endTs} strike={x.strike} print={print} height={m ? 220 : 330} id="big" padTop={52} kicker={<>{x.asset.symbol} / USD · since {windowText(x).slice(0, 5)} · chart: Coinbase 1m reference · strike and settle: Pyth</>} />
        <div style={{ position: 'absolute', right: 16, top: 12, zIndex: 2 }}><Lead m={x} print={print} /></div>
      </div>
      <OddsRow up={s.price} big />
      <div className="rules">
        <div className="panel2 rule"><span className="row gap8 green mono" style={{ fontSize: 13, letterSpacing: '.06em' }}><Ico n="up" s={12} /> UP WINS</span><span className="footnote" style={{ fontSize: 14, lineHeight: '20px' }}>{x.asset.symbol} ends at or above {strike} at {hms(x.endTs)} UTC. Each Up share pays 1.00 ${x.coll.sym}.</span></div>
        <div className="panel2 rule"><span className="row gap8 red mono" style={{ fontSize: 13, letterSpacing: '.06em' }}><Ico n="down" s={12} /> DOWN WINS</span><span className="footnote" style={{ fontSize: 14, lineHeight: '20px' }}>{x.asset.symbol} ends below {strike}. Each Down share pays 1.00 ${x.coll.sym}.</span></div>
        <div className="panel2 rule"><span className="row gap8 mono" style={{ fontSize: 13, letterSpacing: '.06em', color: 'var(--color-lcd-yellow)' }}><Ico n="oracle" s={13} /> PYTH DECIDES</span><span className="footnote" style={{ fontSize: 14, lineHeight: '20px' }}>The first Pyth {x.asset.symbol}/USD print at or after {hms(x.endTs)} settles it. If none lands within 10 minutes, the latest print settles it, marked late.</span></div>
      </div>
      <div className="row gap16 footnote" style={{ flexWrap: 'wrap' }}>
        <span>Round <AddrLink a={pda} /></span><span>Price feed <AddrLink a={x.asset.account.toBase58()} /></span><span>Pool {num(poolValue(x, now), 0)} {x.coll.sym}</span><span>Trading halts {HALT_SECS}s before close</span>
      </div>
    </div>
  )
  return (
    <>
      <div className="crumb">
        <span className="xbtn" style={{ width: 36, height: 36, cursor: 'pointer' }} onClick={() => go('/markets')}><Ico n="back" s={15} /></span>
        <span className="mono dim" style={{ fontSize: 13, letterSpacing: '.06em', cursor: 'pointer' }} onClick={() => go('/markets')}>MARKETS</span><span className="dim">/</span>
        <span className="mono" style={{ fontSize: 13, letterSpacing: '.06em' }}>{x.asset.symbol} UP OR DOWN · {tf(x.horizon)}</span>
      </div>
      {m ? (
        <>
          {detail}
          <div className="row gap10 stickykeys">
            <div className="key up fill f1" style={{ height: 56 }} onClick={() => setSheet('up')}><span className="row gap8"><Ico n="up" s={14} /> Up</span><span className="px num">{s.price.toFixed(2)}</span></div>
            <div className="key down fill f1" style={{ height: 56 }} onClick={() => setSheet('down')}><span className="row gap8"><Ico n="down" s={14} /> Down</span><span className="px num">{(1 - s.price).toFixed(2)}</span></div>
          </div>
          {sheet && <div className="scrim2" onClick={() => setSheet(null)}><div className="plate sheet2 ticket" onClick={(e) => e.stopPropagation()}><Ticket x={x} initialSide={sheet} compact onClose={() => setSheet(null)} /></div></div>}
        </>
      ) : (
        <div className="grid">
          {detail}
          <div className="plate dock ticket"><Ticket x={x} initialSide={sheet || 'up'} onClose={() => go('/markets')} /></div>
        </div>
      )}
      <Foot m={m} />
    </>
  )
}
