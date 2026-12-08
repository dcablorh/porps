import { useEffect, useState } from 'react'
import { useAppState, conn } from '../state'
import { fetchAudit, type AuditRecord, type PorpsMarket } from '../lib/markets'
import { txUrl } from '../lib/config'
import { awaitingRounds, resolvedRounds } from '../lib/derive'
import { AssetIcon, hms, Ico, num, RoundChart, short, tf, windowText, roundId } from '../ui'
import { go } from '../router'
import { useAssetFilter } from '../screens/Markets'
import { LcdHead, Modes, Tri } from './parts'

export function useResolvedList(asset: string) {
  const { markets, now } = useAppState()
  const pick = (x: PorpsMarket) => asset === 'all' || x.asset.symbol === asset
  return { markets, list: resolvedRounds(markets || []).filter(pick), waiting: awaitingRounds(markets || [], now).filter(pick) }
}

export function ResolvedListLcd({ focus, setFocus }: { focus: number; setFocus: (n: number) => void }) {
  const [asset] = useAssetFilter()
  const { markets, list, waiting } = useResolvedList(asset)
  return (
    <>
      <LcdHead />
      <div className="row between"><span className="con-title">Resolved</span><span className="con-tag mute">{list.length} settled</span></div>
      <Modes on="resolved" />
      <div className="con-scroll" style={{ paddingTop: 2 }}>
        {waiting.map((x, i) => (
          <div className={`con-pos tight ${i === focus ? 'on' : ''}`} key={x.pda.toBase58()} style={{ cursor: 'pointer' }} onClick={() => setFocus(i)}>
            <div className="col gap4"><span className="t"><AssetIcon a={x.asset} size={18} />{x.asset.symbol} {tf(x.horizon)}</span><span className="m">{windowText(x, false)} · closed, settling on the first Pyth print at or after close</span></div>
            <div className="col" style={{ alignItems: 'flex-end' }}><span className="con-tag dark">Settling</span></div>
          </div>
        ))}
        {markets === null ? <div className="footnote" style={{ padding: 12 }}>Reading markets…</div>
          : !list.length && !waiting.length ? <div className="footnote" style={{ padding: 12 }}>No resolved rounds yet.</div> : null}
        {list.map((x, j) => {
          const up = x.account.winningSide === 1
          const i = j + waiting.length
          return (
            <div className={`con-pos tight ${i === focus ? 'on' : ''}`} key={x.pda.toBase58()} style={{ cursor: 'pointer' }} onClick={() => { setFocus(i); go(`/r/${x.pda.toBase58()}`) }}>
              <div className="col gap4"><span className="t"><AssetIcon a={x.asset} size={18} />{x.asset.symbol} {tf(x.horizon)}</span><span className="m">{windowText(x)} · strike <b>${num(x.strike, 2)}</b></span></div>
              <div className="col" style={{ alignItems: 'flex-end' }}><span className={`con-tag lead-${up ? 'up' : 'down'}`}><Tri s={9} down={!up} c={up ? 'currentColor' : '#fff'} /> {up ? 'Up' : 'Down'} won</span></div>
            </div>
          )
        })}
      </div>
      <div className="con-fade" />
    </>
  )
}

export function ReceiptLcd({ x }: { x: PorpsMarket }) {
  const [audit, setAudit] = useState<AuditRecord[] | null>(null)
  useEffect(() => { fetchAudit(conn, x.pda).then(setAudit).catch(() => setAudit([])) }, [x.pda.toBase58()])
  const r = audit?.find((a) => a.t === 'resolve')
  const up = x.account.winningSide === 1
  const a = x.asset
  const settle = r ? Number(r.s) : NaN
  const move = settle - x.strike
  const p = (rec?: AuditRecord) => (rec ? Number(rec.px) * 10 ** rec.ex : NaN)
  const conf = r?.c ? Number(r.c) * 10 ** r.ex : NaN
  const late = !!r?.stale || (r ? r.pt < r.end : false)
  return (
    <>
      <LcdHead />
      <div className="row between"><span className="con-title">Resolved</span><span className={`con-verdict ${up ? '' : 'down'}`}><i><Tri s={10} down={!up} c="#fff" /></i>{up ? 'Up won' : 'Down won'}</span></div>
      <Modes on="resolved" />
      <div className="row between"><span className="con-net" style={{ letterSpacing: '.04em' }}><AssetIcon a={a} size={18} /><b style={{ color: '#312f27' }}>{a.symbol} {tf(x.horizon)}</b> · {windowText(x)}</span><span className="con-net">{roundId(x)}</span></div>
      <div className="con-sum" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
        <div><small>Strike · open</small><b>{num(x.strike, 2)}</b></div>
        <div><small>Close · Pyth</small><b>{r ? num(settle, 2) : '…'}</b></div>
        <div className="claim"><small>Move</small><b>{r ? <><Tri s={10} down={move < 0} /> {move >= 0 ? '+' : '−'}{num(Math.abs(move), 2)}</> : '…'}</b></div>
      </div>
      <div className="con-chart" style={{ height: 74, flex: 'none', minHeight: 0 }}><RoundChart asset={a} from={x.startTs} to={x.endTs} strike={x.strike} height={74} id="con-rc" padTop={8} labelSide="left" /></div>
      <div className="con-kick" style={{ margin: 0 }}><span className="row gap6"><Ico n="oracle" s={12} /> Pyth audit</span>{late ? <span className="con-tag dark" style={{ height: 18 }}>Late print</span> : r ? <span className="con-tag lead-up" style={{ height: 18 }}><Ico n="check" s={9} /> On time</span> : null}</div>
      <div className="con-scroll"><div className="con-audit">
        {audit !== null && !r && <div className="ar"><span>Audit</span><span>No Porps audit memo found for this round.</span></div>}
        {r && <>
          <div className="ar"><span>Close price</span><span>${num(p(r), Math.max(a.dp, 4))} {Number.isFinite(conf) ? <span className="dim">± {num(conf, Math.max(a.dp, 4))}</span> : null}<em>raw {r.px} × 10^{r.ex}</em></span></div>
          <div className="ar"><span>Publish time</span><span>{hms(r.pt)} UTC<em>{r.pt >= r.end ? `${r.pt - r.end}s after the ${hms(r.end)} close` : `before the ${hms(r.end)} close: late fallback`}</em></span></div>
          <div className="ar"><span>Feed ID</span><span className="con-mono">{short(`0x${r.fid}`, 10)}<em style={{ fontFamily: 'var(--font-ui)' }}>{a.symbol}/USD</em></span></div>
          <div className="ar"><span>Settlement tx</span><span><span className="con-mono">{short(r.sig, 6)}</span> <a className="con-link" href={txUrl(r.sig)} target="_blank" rel="noreferrer">Explorer</a></span></div>
        </>}
        <div className="ar"><span>Rule</span><span>{a.symbol} closed {Number.isFinite(settle) ? (settle >= x.strike ? 'at or above' : 'below') : '…'} the strike, so {up ? 'Up' : 'Down'} won<em>Up wins at or above the strike</em></span></div>
      </div></div>
    </>
  )
}
