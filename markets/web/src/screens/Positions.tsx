import { useMemo, useState } from 'react'
import { useAppState } from '../state'
import { marketState } from '../lib/pm-amm-helpers'
import type { Holding, PorpsMarket } from '../lib/markets'
import { K } from '../design/kit'
import { AssetIcon, clock, Foot, Html, Ico, Link, num, Ring, Sec, short, TF, TxLink, windowText } from '../ui'
import { go } from '../router'

type Kind = 'open' | 'settling' | 'won' | 'lost' | 'claimed'
export interface Pos { m: PorpsMarket; side: 'up' | 'down'; shares: number; bought: number; cost: number; avg: number; kind: Kind; paid: number; claimSig?: string; holding?: Holding }

const mintCache = new Map<string, { yes: string; no: string }>()

export function usePositions(): Pos[] {
  // All markets of every collateral (USDC, SOL, the retired mock USDC): a past trade must show whatever token the app is set to.
  const { allMarkets, holdings, history, ro, now } = useAppState()
  return useMemo(() => {
    if (!allMarkets) return []
    const byMint = new Map<string, { m: PorpsMarket; side: 'up' | 'down' }>()
    const touched = new Set(history.map((e) => e.mint))
    for (const m of allMarkets) {
      const k = m.pda.toBase58()
      let mm = mintCache.get(k)
      if (!mm) { mm = { yes: ro.yesMint(m.pda).toBase58(), no: ro.noMint(m.pda).toBase58() }; mintCache.set(k, mm) }
      if (touched.has(mm.yes)) byMint.set(mm.yes, { m, side: 'up' })
      if (touched.has(mm.no)) byMint.set(mm.no, { m, side: 'down' })
    }
    const acc = new Map<string, Pos>()
    const key = (m: PorpsMarket, side: string) => `${m.pda.toBase58()}:${side}`
    for (const e of [...history].sort((a, b) => a.ts - b.ts)) {
      const t = byMint.get(e.mint)
      if (!t) continue
      const k = key(t.m, t.side)
      const p = acc.get(k) || { m: t.m, side: t.side, shares: 0, bought: 0, cost: 0, avg: 0, kind: 'open' as Kind, paid: 0 }
      if (e.shares > 0) { p.bought += e.shares; p.cost += Math.max(-e.usdc, 0) }
      else if (e.ts >= t.m.endTs) { p.paid += Math.max(e.usdc, 0); p.claimSig = e.sig }
      else { p.cost -= Math.max(e.usdc, 0) }
      acc.set(k, p)
    }
    for (const h of holdings) {
      for (const side of ['up', 'down'] as const) {
        const sh = side === 'up' ? h.yes : h.no
        if (sh <= 0) continue
        const k = key(h.market, side)
        const p = acc.get(k) || { m: h.market, side, shares: 0, bought: sh, cost: 0, avg: 0, kind: 'open' as Kind, paid: 0 }
        p.shares = sh; p.holding = h
        acc.set(k, p)
      }
    }
    const out: Pos[] = []
    for (const p of acc.values()) {
      const res = p.m.account.resolved
      const winSide = p.m.account.winningSide === 1 ? 'up' : 'down'
      p.avg = p.bought ? p.cost / p.bought : 0
      if (!res) { if (p.shares <= 0) continue; p.kind = p.m.endTs > now ? 'open' : 'settling' }
      else if (p.side !== winSide) { if (p.shares <= 0 && !p.bought) continue; p.kind = 'lost' }
      else if (p.shares > 0) p.kind = 'won'
      else if (p.claimSig) p.kind = 'claimed'
      else continue
      out.push(p)
    }
    return out.sort((a, b) => b.m.endTs - a.m.endTs)
  }, [allMarkets, holdings, history, ro, now])
}

const SidePill = ({ s }: { s: 'up' | 'down' }) => s === 'up' ? <span className="pill win"><Ico n="up" s={9} /> Up</span> : <span className="pill lose"><Ico n="down" s={9} /> Down</span>
const Cell = ({ l, v, small }: { l: string; v: React.ReactNode; small?: string }) => <div className="cell"><span className="label">{l}</span><span className="v">{v}{small ? <> <small>{small}</small></> : null}</span></div>

function Title({ p, sub }: { p: Pos; sub?: string }) {
  return (
    <div className="row gap12" style={{ minWidth: 0, cursor: 'pointer' }} onClick={() => go(p.m.account.resolved ? `/r/${p.m.pda.toBase58()}` : `/trade/${p.m.pda.toBase58()}`)}>
      <span className={`avatar ${p.side}`} style={{ width: 42, height: 42, opacity: p.kind === 'lost' ? 0.45 : 1 }}><Ico n={p.side} s={15} c="#312f27" /></span>
      <div className="col gap6" style={{ minWidth: 0 }}>
        <span className="row gap8"><AssetIcon a={p.m.asset} size={20} /><TF h={p.m.horizon} /><span className="mono num" style={{ fontSize: 15 }}>{windowText(p.m, false)}</span></span>
        <span className="footnote num" style={{ fontSize: 12.5 }}>{sub || `${p.m.asset.symbol} ≥ $${num(p.m.strike, 2)} · round ${short(p.m.pda.toBase58(), 4)}`}</span>
      </div>
    </div>
  )
}

export function Positions({ m }: { m: boolean }) {
  const { kp, balances, now, prints, claim, sell, history, c, coll } = useAppState()
  const all = usePositions()
  const [f, setF] = useState<'all' | 'open' | 'resolved'>('all')
  const open = all.filter((p) => p.kind === 'open' || p.kind === 'settling')
  const resolved = all.filter((p) => !(p.kind === 'open' || p.kind === 'settling'))
  const ready = resolved.filter((p) => p.kind === 'won')
  const readyAmt = ready.reduce((s, p) => s + p.shares, 0)
  const openValue = open.reduce((s, p) => { const st = marketState(p.m.account, now); return s + p.shares * (p.side === 'up' ? st.price : 1 - st.price) }, 0)
  const wins = resolved.filter((p) => p.kind !== 'lost').length
  const empty = all.length === 0
  const seg = <div className="seg">{(['all', 'open', 'resolved'] as const).map((k) => <span key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{k === 'all' ? 'All' : k === 'open' ? `Open ${open.length}` : `Resolved ${resolved.length}`}</span>)}</div>
  const head = (
    <div className="row between" style={{ alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
      <div className="col gap8"><div className="kicker">Burner {kp ? short(kp.publicKey.toBase58(), 4) : '…'} · devnet</div><h1 className="disp" style={{ fontSize: m ? 34 : 48, lineHeight: 1 }}>My positions</h1></div>
      {m ? null : seg}
    </div>
  )
  const sgrid = (
    <div className="sgrid">
      <div className="panel stat-card"><span className="label">Open value</span><span className="big num">{num(openValue, 2)}</span><span className="footnote num">{c.sym} · mark price</span></div>
      <div className="panel stat-card"><span className="label">Open positions</span><span className="big num">{open.length}</span><span className="footnote">{[...new Set(open.map((p) => `${p.m.asset.symbol} ${p.m.horizon}`))].join(', ') || 'None live'}</span></div>
      <div className="panel stat-card" style={ready.length ? { borderColor: 'var(--color-up-line)' } : undefined}><span className="label">Ready to claim</span><span className={`big num ${ready.length ? 'green glow-gs' : ''}`}>{num(readyAmt, 2)}</span><span className="footnote num">{c.sym}</span></div>
      <div className="panel stat-card"><span className="label">Settled</span><span className="big num">{resolved.length}</span><span className="footnote">{resolved.length ? `${wins} won · ${resolved.length - wins} lost` : 'No calls yet'}</span></div>
    </div>
  )
  const thead = (cols: string[]) => m ? null : <div className="thead">{cols.map((c) => <span key={c} className="label">{c}</span>)}</div>

  const openRow = (p: Pos) => {
    const st = marketState(p.m.account, now)
    const val = p.shares * (p.side === 'up' ? st.price : 1 - st.price)
    const print = prints[p.m.asset.symbol]
    const leading = print ? (print.usd >= p.m.strike ? 'up' : 'down') : null
    const left = p.m.endTs - now
    const status = p.kind === 'settling' ? <span className="pill band">Settling</span> : leading ? <span className={`ribbon ${leading === 'up' ? 'matcha' : 'red'}`}><Ico n={leading} s={10} /> {leading === 'up' ? 'Up' : 'Down'} leads</span> : null
    const clk = <div className="row gap10"><Ring size={m ? 46 : 52} left={left} total={p.m.endTs - p.m.startTs} text={clock(left)} /><div className="col gap4"><span className="label">Closes in</span>{status}{p.kind === 'open' && p.holding && left > 60 ? <a className="plink" style={{ fontSize: 11, cursor: 'pointer' }} onClick={() => sell(p.holding!)}>Sell now</a> : null}</div></div>
    if (m) return (
      <div className="pos" key={p.m.pda.toBase58() + p.side}>
        <div className="row between"><Title p={p} /><SidePill s={p.side} /></div>
        <div className="pgrid"><Cell l="Cost" v={num(p.cost, 2)} small={p.m.coll.sym} /><Cell l="Live value" v={<span className="green">{num(val, 2)}</span>} small={p.m.coll.sym} /><Cell l="Shares · avg" v={`${num(p.shares, 2)} · ${p.avg.toFixed(3)}`} /><Cell l="Payout if correct" v={num(p.shares, 2)} small={p.m.coll.sym} /></div>
        <div className="hair" />{clk}
      </div>
    )
    return (
      <div className="pos" key={p.m.pda.toBase58() + p.side}>
        <Title p={p} /><div><SidePill s={p.side} /></div><Cell l="Cost" v={num(p.cost, 2)} small={p.m.coll.sym} /><Cell l="Shares · avg" v={`${num(p.shares, 2)} · ${p.avg.toFixed(3)}`} />
        <div className="cell"><span className="label">Live value</span><span className="v green" style={{ fontSize: 20 }}>{num(val, 2)} <small>{p.m.coll.sym}</small></span><span className="footnote" style={{ fontSize: 12 }}>pays {num(p.shares, 2)} if correct</span></div>
        {clk}
      </div>
    )
  }

  const resRow = (p: Pos) => {
    const up = p.m.account.winningSide === 1
    const note = `${up ? 'Up' : 'Down'} won · strike $${num(p.m.strike, 2)}`
    const pay = p.kind === 'lost' ? 0 : p.kind === 'claimed' ? p.paid : p.shares
    const payTxt = p.kind === 'lost' ? <span className="red">0.00</span> : <span className="green">{num(pay, 2)}</span>
    const outcome = p.kind === 'lost' ? <span className="pill lose"><Ico n="close" s={9} /> Lost</span> : <span className="pill win"><Ico n="check" s={10} /> Won</span>
    const action = p.kind === 'won' ? <div className="cbtn" style={{ cursor: 'pointer' }} onClick={() => p.holding && claim([p.holding])}><Ico n="check" s={14} /> Claim {num(p.shares, 2)}</div>
      : p.kind === 'claimed' ? <div className="col gap6" style={{ alignItems: 'stretch' }}><div className="cdone"><Ico n="check" s={14} /> Claimed</div><span style={{ textAlign: 'center' }}>{p.claimSig && <TxLink sig={p.claimSig}>{short(p.claimSig, 4)}</TxLink>}</span></div>
        : <div className="cdone" style={{ color: 'var(--color-lcd-dim)' }}>Nothing to claim</div>
    const label = p.kind === 'claimed' ? 'Paid out' : p.kind === 'lost' ? 'Payout' : 'Payout ready'
    if (m) return (
      <div className={`pos ${p.kind === 'lost' ? 'lost' : 'won'}`} key={p.m.pda.toBase58() + p.side}>
        <div className="row between"><Title p={p} sub={note} />{outcome}</div>
        <div className="pgrid"><Cell l="Your call" v={<SidePill s={p.side} />} /><Cell l="Cost" v={num(p.cost, 2)} small={p.m.coll.sym} /><Cell l="Shares · avg" v={`${num(p.bought, 2)} · ${p.avg.toFixed(3)}`} /><Cell l={label} v={payTxt} small={p.m.coll.sym} /></div>
        {action}<div><Link small onClick={() => go(`/r/${p.m.pda.toBase58()}`)}>View Pyth receipt</Link></div>
      </div>
    )
    return (
      <div className={`pos ${p.kind === 'lost' ? 'lost' : 'won'}`} key={p.m.pda.toBase58() + p.side}>
        <Title p={p} sub={note} /><div><SidePill s={p.side} /></div><Cell l="Cost" v={num(p.cost, 2)} small={p.m.coll.sym} /><Cell l="Shares · avg" v={`${num(p.bought, 2)} · ${p.avg.toFixed(3)}`} />
        <div className="cell"><span className="label">{label}</span><span className="v" style={{ fontSize: 20 }}>{payTxt} <small>{p.m.coll.sym}</small></span><span>{outcome}</span></div>
        {action}
      </div>
    )
  }

  const body = empty ? (
    <div className="plate empty">
      <Html h={K.synth('100%', m ? 160 : 220, { id: 'eg', opacity: 0.2 })} />
      <div style={{ position: 'relative' }} className="col gap16">
        <div style={{ display: 'flex', justifyContent: 'center' }}><span className="disp" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 26px', borderRadius: 99, background: 'var(--color-lcd-yellow)', color: 'var(--color-lcd-ink)', fontSize: m ? 30 : 38, transform: 'rotate(-3deg)', border: '2px solid var(--color-lcd-line)' }}><Ico n="up" s={22} c="#312f27" /> ?.?? <Ico n="down" s={22} c="#312f27" /></span></div>
        <div className="disp" style={{ fontSize: m ? 26 : 34, lineHeight: 1.05 }}>No positions yet</div>
        <div className="dim" style={{ maxWidth: 460, margin: '0 auto', fontSize: 16, lineHeight: '24px' }}>Pick a round on SOL, BTC or ETH, call Up or Down, and your position shows up here with a live value and countdown.</div>
        <div className="row gap12" style={{ justifyContent: 'center', ...(m ? { flexDirection: 'column', alignItems: 'stretch' } : {}) }}><span className="btn" style={{ cursor: 'pointer' }} onClick={() => go('/markets')}>Open markets <Ico n="ext" s={12} c="#fff" /></span></div>
        <div className="footnote" style={{ fontSize: 13 }}>{balances ? `Your burner wallet is ready. Balance ${coll === 'sol' ? `${num(balances.sol, 3)} SOL` : `${num(balances.usdc, 2)} USDC`} on devnet.` : 'Setting up your burner wallet…'}{!history.length && balances && balances.usdc === 0 ? ' New wallets get a one-time USDC grant; after that, top up at faucet.circle.com (USDC) or faucet.solana.com (SOL) from the wallet menu.' : ''}</div>
      </div>
    </div>
  ) : (
    <>
      {ready.length > 0 && (
        <div className="claimbar">
          <div className="row gap16"><span className="avatar up" style={{ width: 46, height: 46 }}><Ico n="check" s={20} c="#312f27" /></span><div className="col gap4"><span className="disp" style={{ fontSize: m ? 20 : 24, lineHeight: 1.1 }}>{ready.length} win{ready.length > 1 ? 's' : ''} ready to claim</span><span className="footnote" style={{ fontSize: 14 }}>{ready.map((p) => `${p.m.asset.symbol} ${p.m.horizon} ${windowText(p.m, false)}`).join(' · ')} · <span className="num">{num(readyAmt, 2)} USDC</span></span></div></div>
          <div className="cbtn" style={{ cursor: 'pointer', ...(m ? {} : { width: 240 }) }} onClick={() => claim(ready.map((p) => p.holding!).filter(Boolean))}><Ico n="check" s={14} /> Claim {num(readyAmt, 2)} <span className="nu">{ready[0]?.m.coll.sym ?? 'USDC'}</span></div>
        </div>
      )}
      {f !== 'resolved' && (
        <div className="col gap12">
          <div className="row between" style={{ alignItems: 'flex-end' }}><Sec kicker="Live" title="Open positions" />{m ? null : <span className="chip panel2"><span className="dot" />Values update with the market</span>}</div>
          <div className="col gap12">{open.length ? <>{thead(['Market', 'Your call', 'Cost', 'Shares · avg', 'Live value', 'Status'])}{open.map(openRow)}</> : <div className="panel footnote" style={{ padding: 20 }}>No open positions. <a className="plink" style={{ cursor: 'pointer' }} onClick={() => go('/markets')}>Open markets</a></div>}</div>
        </div>
      )}
      {f !== 'open' && (
        <div className="col gap12">
          <div className="row between" style={{ alignItems: 'flex-end' }}><Sec kicker="Settled by Pyth" title="Resolved" /></div>
          <div className="col gap12">{resolved.length ? <>{thead(['Market', 'Your call', 'Cost', 'Shares · avg', 'Payout', 'Action'])}{resolved.map(resRow)}</> : <div className="panel footnote" style={{ padding: 20 }}>Nothing settled yet.</div>}</div>
        </div>
      )}
      <div className="footnote" style={{ fontSize: 13, lineHeight: '19px' }}>A winning share pays 1 {c.sym}. Live value uses the current pool price and can change until the round closes. Cost and average come from your wallet's own transactions on devnet. Devnet USDC has no cash value.</div>
    </>
  )
  return (
    <div className="col gap24" style={{ marginTop: m ? 0 : 28 }}>
      {head}{m ? seg : null}{sgrid}{body}<Foot m={m} />
    </div>
  )
}
