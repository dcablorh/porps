import { useAppState } from '../state'
import { marketState } from '../lib/pm-amm-helpers'
import { AssetIcon, clock, Ico, num, Ring, tf, windowText, short, TxLink } from '../ui'
import { go } from '../router'
import { usePositions, type Pos } from '../screens/Positions'
import { LcdHead, Modes, Tri } from './parts'

export const posKey = (p: Pos) => `${p.m.pda.toBase58()}:${p.side}`

export function PositionsLcd({ focus, setFocus }: { focus: number; setFocus: (n: number) => void }) {
  const { now, c } = useAppState()
  const all = usePositions()
  const open = all.filter((p) => p.kind === 'open' || p.kind === 'settling')
  const settled = all.filter((p) => !(p.kind === 'open' || p.kind === 'settling'))
  const openValue = open.reduce((s, p) => { const st = marketState(p.m.account, now); return s + p.shares * (p.side === 'up' ? st.price : 1 - st.price) }, 0)
  const toClaim = settled.filter((p) => p.kind === 'won').reduce((s, p) => s + p.shares, 0)
  const claimed = settled.filter((p) => p.kind === 'claimed').reduce((s, p) => s + p.paid, 0)
  return (
    <>
      <LcdHead />
      <div className="row between"><span className="con-title">Positions</span><span className="con-tag mute">{open.length} open · {settled.length} settled</span></div>
      <Modes on="positions" />
      {all.length > 0 && (
        <div className="con-sum"><div><small>Open value</small><b>{num(openValue, c.dp)}</b></div><div className="claim"><small>To claim</small><b>{num(toClaim, c.dp)}</b></div><div><small>Claimed</small><b>{num(claimed, c.dp)}</b></div></div>
      )}
      <div className="con-scroll" style={{ paddingTop: 2 }}>
        {!all.length ? (
          <div className="col gap12" style={{ alignItems: 'center', textAlign: 'center', padding: '30px 10px' }}>
            <span className="disp" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 22px', borderRadius: 99, background: 'var(--color-up)', color: '#312f27', fontSize: 30, transform: 'rotate(-3deg)', border: '2px solid var(--color-lcd-line)' }}><Ico n="up" s={20} c="#312f27" /> ?.?? <Ico n="down" s={20} c="#312f27" /></span>
            <div className="disp" style={{ fontSize: 26, lineHeight: 1.05 }}>No positions yet</div>
            <div className="footnote" style={{ maxWidth: 300 }}>Pick a round on SOL, BTC or ETH, call Up or Down, and your position shows up here with a live value and countdown.</div>
          </div>
        ) : all.map((p, i) => <PosRow key={posKey(p)} p={p} on={i === Math.min(focus, all.length - 1)} onFocus={() => setFocus(i)} />)}
      </div>
      <div className="con-fade" />
    </>
  )
}

function PosRow({ p, on, onFocus }: { p: Pos; on: boolean; onFocus: () => void }) {
  const { now, claim } = useAppState()
  const st = marketState(p.m.account, now)
  const sym = p.m.coll.sym
  const dp = p.m.coll.dp
  const val = p.shares * (p.side === 'up' ? st.price : 1 - st.price)
  const left = p.m.endTs - now
  const up = p.m.account.winningSide === 1
  const isOpen = p.kind === 'open' || p.kind === 'settling'
  const open = () => { onFocus(); go(p.m.account.resolved ? `/r/${p.m.pda.toBase58()}` : `/trade/${p.m.pda.toBase58()}`) }
  return (
    <div className={`con-pos ${on ? 'on' : ''} ${p.kind === 'lost' ? 'lost' : ''} ${isOpen ? '' : 'tight'}`} style={{ cursor: 'pointer' }} onClick={open}>
      <div className="col gap4">
        <span className="t"><AssetIcon a={p.m.asset} size={18} />{p.m.asset.symbol} {tf(p.m.horizon)}<span className={`con-side ${p.side}`}><Tri s={9} down={p.side === 'down'} /> {p.side === 'up' ? 'Up' : 'Down'}</span></span>
        {isOpen ? <span className="m">{windowText(p.m, false)} · cost <b>{num(p.cost, dp)}</b> · value <b>{num(val, dp)}</b></span>
          : p.kind === 'claimed' ? <span className="m">Paid <b>{num(p.paid, dp)} {sym}</b> · {p.claimSig && <TxLink sig={p.claimSig}><span className="con-link">{short(p.claimSig, 4)}</span></TxLink>}</span>
            : p.kind === 'won' ? <span className="m">{up ? 'Up' : 'Down'} won · {windowText(p.m, false)} · <b>{num(p.shares, 2)}</b> sh</span>
              : <span className="m">{up ? 'Up' : 'Down'} won · payout <b>0.00</b></span>}
      </div>
      <div className="col" style={{ alignItems: 'flex-end', gap: 4 }}>
        {p.kind === 'open' ? <Ring size={40} left={left} total={p.m.endTs - p.m.startTs} text={clock(left)} />
          : p.kind === 'settling' ? <span className="con-tag dark">Settling</span>
            : p.kind === 'won' ? <span className="con-tag lead-up"><Ico n="check" s={9} /> Won</span>
              : p.kind === 'claimed' ? <span className="con-act done"><Ico n="check" s={9} /> Claimed</span>
                : <><span className="con-tag lead-down"><Ico n="close" s={9} c="#fff" /> Lost</span><span className="m">Nothing to claim</span></>}
      </div>
      {p.kind === 'won' && (
        <div className="m" style={{ gridColumn: '1/-1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Payout <b>{num(p.shares, dp)} {sym}</b></span>
          <span className="con-act claim" style={{ cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); onFocus(); if (p.holding) claim([p.holding]) }}><Ico n="check" s={9} /> Claim {num(p.shares, 2)}</span>
        </div>
      )}
    </div>
  )
}
