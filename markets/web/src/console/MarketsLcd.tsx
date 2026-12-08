import { useEffect } from 'react'
import { useAppState } from '../state'
import { awaitingRounds, liveRounds, resolvedRounds } from '../lib/derive'
import { marketState } from '../lib/pm-amm-helpers'
import type { PorpsMarket } from '../lib/markets'
import { HALT_SECS } from '../lib/config'
import { AssetIcon, clock, hm, horizonSecs, Ico, Ring, tf, windowText } from '../ui'
import { go } from '../router'
import { useAssetFilter } from '../screens/Markets'
import { AssetChips, LcdHead, Modes, TfSeg, Tri } from './parts'

export function useMarketsList(hz: string, asset: string) {
  const { markets, now } = useAppState()
  const pick = (x: PorpsMarket) => (asset === 'all' || x.asset.symbol === asset) && (hz === 'all' || x.horizon === hz)
  const live = liveRounds(markets || [], now).filter(pick).sort((a, b) => a.endTs - b.endTs)
  return { markets, live, pick }
}

export function MarketsLcd({ hz, setHz, focus, setFocus }: { hz: string; setHz: (h: string) => void; focus: number; setFocus: (n: number) => void }) {
  const { now, prints, coll } = useAppState()
  const [asset, setAsset] = useAssetFilter()
  const { markets, live, pick } = useMarketsList(hz, asset)
  const waitingShort = markets !== null && live.length === 0 && hz !== '1h'
  useEffect(() => { if (waitingShort) fetch('/api/presence', { method: 'POST' }).catch(() => {}) }, [waitingShort, hz])
  // Up next: the round that follows each live round (its window starts when the live one closes).
  const next = live.map((x) => ({ a: x.asset, h: x.horizon, start: x.endTs, coll: x.coll })).sort((a, b) => a.start - b.start).slice(0, 3)
  const sel = live[Math.min(focus, Math.max(0, live.length - 1))]
  const empty = hz === '5m' && coll === 'sol' ? '5 minute rounds run on SOL in USDC only. Switch to USDC to trade them.' : hz === '5m' && asset !== 'all' && asset !== 'SOL' ? '5 minute rounds run on SOL only.' : hz === '1h' ? 'The next round is opening. New 1 hour rounds appear here within a minute of the top of the hour.' : 'Opening the next round for you, about a minute.'
  void pick
  return (
    <>
      <LcdHead />
      <div className="row between"><span className="con-title">Markets</span><TfSeg hz={hz} setHz={setHz} allowAll /></div>
      <Modes on="markets" />
      <div className="row between"><AssetChips asset={asset} setAsset={setAsset} /></div>
      <div className="con-scroll">
        <div className="con-kick" style={{ marginTop: 2 }}><span>Live now</span><span>{live.length} live{next.length ? ` · ${next.length} next` : ''}</span></div>
        {markets === null ? <div className="footnote" style={{ padding: 12 }}>Reading markets from Solana devnet…</div>
          : !live.length ? <div className="con-round" style={{ display: 'block', padding: 14 }}><span className="footnote">{empty}</span></div> : null}
        {live.map((x, i) => <RoundRow key={x.pda.toBase58()} x={x} on={sel === x} onFocus={() => setFocus(i)} />)}
        {next.length > 0 && <div className="con-kick"><span>Up next</span><span>{next.length}</span></div>}
        {next.map((n) => {
          const total = horizonSecs(n.h), left = n.start - now
          return (
            <div className="con-round next" key={`${n.a.symbol}${n.h}${n.start}${n.coll.key}`}>
              <div className="col gap4"><span className="t"><AssetIcon a={n.a} size={20} />{n.a.symbol} up or down</span><span className="w"><span className="con-tf">{tf(n.h)}</span> · {hm(n.start)} to {hm(n.start + total)} UTC</span></div>
              <div className="col" style={{ alignItems: 'center', gap: 1 }}><Ring size={40} left={left} total={total} text={clock(left)} color="#ff5e24" /><span className="w" style={{ fontSize: 9, letterSpacing: '.08em' }}>OPENS</span></div>
              <div className="px" style={{ gridColumn: '1/-1', justifyContent: 'space-between' }}><span className="w">Strike is the Pyth {n.a.symbol}/USD price at open</span><span className="con-tag mute">Up next</span></div>
            </div>
          )
        })}
      </div>
      <div className="con-fade" />
    </>
  )
}

function RoundRow({ x, on, onFocus }: { x: PorpsMarket; on: boolean; onFocus: () => void }) {
  const { now, prints } = useAppState()
  const s = marketState(x.account, now)
  const left = x.endTs - now, total = x.endTs - x.startTs
  const print = prints[x.asset.symbol]
  const halted = left <= HALT_SECS
  const lead = print ? (print.usd >= x.strike ? 'up' : 'down') : null
  const open = (side?: 'up' | 'down') => { if (halted && side) return; go(`/trade/${x.pda.toBase58()}${side ? `?side=${side}` : ''}`) }
  return (
    <div className={`con-round ${on ? 'on' : ''} ${halted ? 'closed' : ''}`} style={{ cursor: 'pointer' }} onClick={() => { onFocus(); open() }}>
      <div className="col gap4"><span className="t"><AssetIcon a={x.asset} size={20} />{x.asset.symbol} up or down</span><span className="w"><span className="con-tf">{tf(x.horizon)}</span> · {windowText(x)}</span></div>
      <div className="col" style={{ alignItems: 'center', gap: 1 }}><Ring size={40} left={left} total={total} text={clock(left)} color={halted ? '#f34646' : undefined} /><span className="w" style={{ fontSize: 9, letterSpacing: '.08em' }}>LEFT</span></div>
      <div className="px"><span><em>Strike</em> ${x.strike.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span><span><em>Now</em> {print ? `$${print.usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '…'}</span></div>
      <div>{halted ? <span className="con-tag dark">Trading closed</span> : lead ? <span className={`con-tag lead-${lead}`}><Tri s={9} down={lead === 'down'} c={lead === 'down' ? '#fff' : 'currentColor'} /> {lead === 'up' ? 'Up' : 'Down'} leads</span> : null}</div>
      <div className={`con-odds ${halted ? 'off' : ''}`} style={{ gridColumn: '1/-1' }}>
        <span className="u" onClick={(e) => { e.stopPropagation(); onFocus(); open('up') }}><Tri s={9} /> Up {s.price.toFixed(2)}</span>
        <span className="d" onClick={(e) => { e.stopPropagation(); onFocus(); open('down') }}><Tri s={9} down c={halted ? '#5c6066' : '#f34646'} /> Down {(1 - s.price).toFixed(2)}</span>
        {on && !halted ? <span className="con-tag dark" style={{ marginLeft: 'auto', height: 22 }}><Ico n="check" s={9} c="#fff" /> Selected</span> : null}
        {halted ? <span className="w" style={{ marginLeft: 'auto', alignSelf: 'center' }}>Settles {new Date(x.endTs * 1000).toISOString().slice(11, 19)}</span> : null}
      </div>
    </div>
  )
}
