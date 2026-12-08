import { useEffect, useState } from 'react'
import { useAppState } from '../state'
import { ASSETS, type AssetInfo } from '../lib/assets'
import { liveRounds, poolValue, resolvedRounds, awaitingRounds } from '../lib/derive'
import { marketState } from '../lib/pm-amm-helpers'
import type { PorpsMarket } from '../lib/markets'
import { HALT_SECS } from '../lib/config'
import { K } from '../design/kit'
import { Html, AssetIcon, AssetTabs, clock, Foot, hm, hms, horizonSecs, HORIZON_ORDER, Ico, Lead, nextWindowPhrase, num, OddsRow, Ring, RoundChart, roundId, tf, TF, windowText } from '../ui'
import { conn } from '../state'
import { useSettle } from '../lib/settle'
import { go } from '../router'
import { usePhoenix } from '../lib/phoenix'

export function useAssetFilter() {
  const [on, setOn] = useState(() => localStorage.getItem('porps-asset') || 'all')
  return [on, (s: string) => { localStorage.setItem('porps-asset', s); setOn(s) }] as const
}

/** Live Pyth price per asset, with the move since the current 1H round opened (its Pyth strike). */
export function PriceTicker({ compact = false }: { compact?: boolean }) {
  const { prints, markets, now } = useAppState()
  const live = liveRounds(markets || [], now)
  return (
    <div className="atick">
      {ASSETS.map((a) => {
        const p = prints[a.symbol]
        const r = live.find((x) => x.asset.symbol === a.symbol && x.horizon === '1h') || live.find((x) => x.asset.symbol === a.symbol)
        const mv = p && r ? p.usd - r.strike : null
        return (
          <div className="arow" key={a.symbol}>
            <span className="row gap8"><AssetIcon a={a} size={compact ? 20 : 22} /><span className="sym">{a.symbol}</span></span>
            <span className="px num">{p ? `$${num(p.usd, 2)}` : '…'}</span>
            {mv != null
              ? <span className={`mv num ${mv >= 0 ? 'green' : 'red'}`} title={`Since the ${roundId(r!)} open`}><Ico n={mv >= 0 ? 'up' : 'down'} s={9} /> {mv >= 0 ? '+' : '−'}{num(Math.abs(mv), a.dp >= 4 ? 3 : 2)}</span>
              : <span className="mv num dim" title="Pyth confidence">±{p ? num(p.conf, 2) : '…'}</span>}
            <PhoenixLine symbol={a.symbol} />
          </div>
        )
      })}
    </div>
  )
}

/** Live Phoenix Eternal mid/spread, labeled mainnet. Not used to settle rounds. */
export function PhoenixLine({ symbol }: { symbol: string }) {
  const q = usePhoenix()
  const b = q?.books[symbol]
  if (!b) return null
  const mid = Number.isFinite(b.mid) ? `$${num(b.mid, 2)}` : '…'
  const sp = b.spreadBps != null ? `${num(b.spreadBps, 1)} bps wide` : 'live book'
  return (
    <a className="phx" href={q!.tradeUrl} target="_blank" rel="noreferrer" title={q!.label}>
      Phoenix mid {mid} · {sp} · mainnet perps <Ico n="ext" s={10} />
    </a>
  )
}

function Stat({ icon, label, value, unit }: { icon: string; label: string; value: string; unit?: string }) {
  return <div className="col gap4"><span className="label row gap6"><Ico n={icon} s={12} /> {label}</span><span className="mono num" style={{ fontSize: 16 }}>{value}{unit ? <> <span className="dim" style={{ fontSize: 12 }}>{unit}</span></> : null}</span></div>
}

export function LiveCard({ x, m, i }: { x: PorpsMarket; m: boolean; i: number }) {
  const { now, prints, stats } = useAppState()
  const s = marketState(x.account, now)
  const left = x.endTs - now, total = x.endTs - x.startTs
  const print = prints[x.asset.symbol]
  const st = stats?.byMarket?.[x.pda.toBase58()]
  const halted = left <= HALT_SECS
  const open = (side?: 'up' | 'down') => go(`/trade/${x.pda.toBase58()}${side ? `?side=${side}` : ''}`)
  return (
    <div className="plate lcard round" style={{ cursor: 'pointer' }} onClick={() => open()}>
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div className={`col ${m ? 'gap8' : 'gap10'}`}>
          <div className="row gap8"><AssetIcon a={x.asset} size={m ? 22 : 24} /><TF h={x.horizon} />{halted ? <span className="pill band">Closing</span> : <span className="pill win"><span className="dot" style={{ background: '#312f27', boxShadow: 'none', width: 6, height: 6 }} />Live</span>}</div>
          <div className="disp" style={{ fontSize: m ? 24 : 28, lineHeight: 1 }}>{x.asset.symbol} up or down</div>
          <div className="mono dim num" style={{ fontSize: m ? 12 : 13, letterSpacing: '.04em' }}>{windowText(x)}{m ? '' : ` · ROUND ${roundId(x)}`}</div>
        </div>
        <div className="col" style={{ alignItems: 'center', gap: 4 }}><Ring size={m ? 54 : 64} left={left} total={total} text={clock(left)} /><span className="label">Left</span></div>
      </div>
      <div className="row between">
        <div className="row gap20">
          <div className="col gap4"><span className="label">{m ? 'Strike' : 'Strike · Pyth at open'}</span><span className="disp num" style={{ fontSize: m ? 24 : 28, lineHeight: 1 }}>${num(x.strike, 2)}</span></div>
          <div className="col gap4"><span className="label">{x.asset.symbol} now</span><span className="disp num glow-gs" style={{ fontSize: m ? 24 : 28, lineHeight: 1 }}>{print ? `$${num(print.usd, 2)}` : '…'}</span></div>
        </div>
        <Lead m={x} print={print} />
      </div>
      <RoundChart asset={x.asset} from={x.startTs} to={x.endTs} strike={x.strike} print={print} height={m ? 124 : 168} id={`lc${i}`} padTop={8} labelSide="left" />
      <OddsRow up={s.price} big={!m} />
      <div className="row between">
        <Stat icon="bars" label="Volume" value={num(st?.volume ?? 0, 2)} unit={x.coll.sym} />
        <Stat icon="users" label="Traders" value={String(st?.users ?? 0)} />
        <Stat icon="pool" label="Liquidity" value={num(poolValue(x, now), 0)} unit={x.coll.sym} />
      </div>
      <div className="row gap10">
        <div className={`key up f1 ${halted ? 'off' : ''}`} style={{ height: 52 }} onClick={(e) => { e.stopPropagation(); if (!halted) open('up') }}><span className="row gap8"><Ico n="up" s={14} /> Up</span><span className="px num">{s.price.toFixed(2)}{m ? null : <small>{x.coll.sym}</small>}</span></div>
        <div className={`key down f1 ${halted ? 'off' : ''}`} style={{ height: 52 }} onClick={(e) => { e.stopPropagation(); if (!halted) open('down') }}><span className="row gap8"><Ico n="down" s={14} /> Down</span><span className="px num">{(1 - s.price).toFixed(2)}{m ? null : <small>{x.coll.sym}</small>}</span></div>
      </div>
    </div>
  )
}

export function NextCard({ a, h, start, m }: { a: AssetInfo; h: string; start: number; m: boolean }) {
  const { now } = useAppState()
  const total = horizonSecs(h), left = start - now
  const w = { startTs: start, endTs: start + total }
  if (m) return (
    <div className="mrow"><Ring size={44} left={left} total={total} text={clock(left)} color="#ff5e24" />
      <div className="f1 col gap4"><span className="row gap8"><AssetIcon a={a} size={20} /><TF h={h} /></span><span className="mono num" style={{ fontSize: 14 }}>{a.symbol} up or down · {windowText(w, false)}</span></div>
      <span className="pill neutral">Opens in</span></div>
  )
  return (
    <div className="panel ncard">
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div className="col gap10">
          <div className="row gap8"><AssetIcon a={a} size={22} /><TF h={h} /><span className="pill neutral">Up next</span></div>
          <div className="disp" style={{ fontSize: 24, lineHeight: 1 }}>{a.symbol} up or down</div>
          <div className="mono dim num" style={{ fontSize: 13, letterSpacing: '.04em' }}>{windowText(w)} · ROUND {roundId({ asset: a, horizon: h, startTs: start })}</div>
        </div>
        <div className="col" style={{ alignItems: 'center', gap: 4 }}><Ring size={56} left={left} total={total} text={clock(left)} color="#ff5e24" /><span className="label">Opens in</span></div>
      </div>
      <div className="panel2 row gap10" style={{ padding: '12px 14px', borderRadius: 14 }}><Ico n="oracle" s={16} c="#5c6066" /><span className="footnote" style={{ fontSize: 14, lineHeight: '19px' }}>The strike is the Pyth {a.symbol}/USD price when the round opens. Not tradable yet.</span></div>
      <OddsRow up={0.5} />
      <div className="row gap10">
        <div className="key off f1" style={{ height: 48 }}><span className="row gap8"><Ico n="up" s={13} /> Up</span><span className="px num">0.50</span></div>
        <div className="key off f1" style={{ height: 48 }}><span className="row gap8"><Ico n="down" s={13} /> Down</span><span className="px num">0.50</span></div>
      </div>
    </div>
  )
}

export function ResolvedRow({ x, m }: { x: PorpsMarket; m: boolean }) {
  const { stats } = useAppState()
  const up = x.account.winningSide === 1
  const vol = stats?.byMarket?.[x.pda.toBase58()]?.volume
  const r = useSettle(conn, x.pda, true)
  return (
    <div className={m ? 'mrow' : 'rrow'} style={{ cursor: 'pointer' }} onClick={() => go(`/r/${x.pda.toBase58()}`)}>
      <span className={`avatar ${up ? 'up' : 'down'}`} style={{ width: m ? 38 : 40, height: m ? 38 : 40 }}><Ico n={up ? 'up' : 'down'} s={14} c="#312f27" /></span>
      <div className="f1 col gap4">
        <span className="row gap8"><AssetIcon a={x.asset} size={18} /><span className="mono num" style={{ fontSize: m ? 14 : 15 }}>{x.asset.symbol} · {tf(x.horizon)} · {windowText(x, false)}</span>{m ? null : <span className="footnote num" style={{ fontSize: 12 }}>{roundId(x)}</span>}</span>
        <span className="footnote num">{r?.s ? `$${num(x.strike, 2)} to $${num(Number(r.s), 2)}` : `Strike $${num(x.strike, 2)}`}{!m ? ` · ${num(vol ?? 0, 2)} ${x.coll.sym}` : ''}</span>
      </div>
      <span className={`pill ${up ? 'win' : 'lose'}`}><Ico n={up ? 'up' : 'down'} s={9} /> {up ? 'Up' : 'Down'}</span>
    </div>
  )
}

export function Markets({ m }: { m: boolean }) {
  const { markets, now, prints, coll, setColl, c } = useAppState()
  const [asset, setAsset] = useAssetFilter()
  const [hz, setHz] = useState<'all' | (typeof HORIZON_ORDER)[number]>('all')
  const pick = (x: PorpsMarket) => (asset === 'all' || x.asset.symbol === asset) && (hz === 'all' || x.horizon === hz)
  const live = liveRounds(markets || [], now).filter(pick)
  // Short-timeframe empty state on screen: tell the keeper someone is waiting (the heartbeat also runs every minute).
  const waitingShort = live.length === 0 && hz !== '1h'
  useEffect(() => { if (waitingShort) fetch('/api/presence', { method: 'POST' }).catch(() => {}) }, [waitingShort, hz])
  const next = live.map((x) => ({ a: x.asset, h: x.horizon, start: x.endTs })).sort((a, b) => a.start - b.start)
  const resolved = resolvedRounds(markets || []).filter(pick).slice(0, 6)
  const awaiting = awaitingRounds(markets || [], now).filter(pick)
  const latest = Math.max(0, ...Object.values(prints).map((p) => p.publishTime))
  const counts = Object.fromEntries(ASSETS.map((a) => [a.symbol, liveRounds(markets || [], now).filter((x) => x.asset.symbol === a.symbol).length]))

  const hero = (
    <div className="plate hero mhero">
      <Html h={K.synth('100%', m ? 140 : 200, { id: 'hg', opacity: 0.2 })} />
      <div className={m ? 'col gap12' : 'row between'} style={{ position: 'relative', alignItems: m ? 'stretch' : 'flex-end', gap: m ? 12 : 28, width: '100%' }}>
        <div className="col gap16 f1">
          <span className="chip yellow">Devnet USDC & SOL · Solana devnet</span>
          <div className="disp" style={{ fontSize: m ? 40 : 64, lineHeight: 0.95 }}>Crypto up<br /><span className="green glow-g">or down.</span></div>
          <div className="dim" style={{ maxWidth: 540, fontSize: m ? 15 : 18, lineHeight: m ? '22px' : '27px' }}>Rolling 15 minute and 1 hour rounds on SOL, BTC and ETH, plus 5 minute SOL rounds in USDC. Pick <Ico n="up" s={13} c="#312f27" /> Up or <Ico n="down" s={13} c="#f34646" /> Down, and a live Pyth price settles it.</div>
          <div className="row gap8" role="radiogroup" aria-label="Trade with">
            {(['usdc', 'sol'] as const).map((k) => (
              <span key={k} role="radio" aria-checked={coll === k} className={`chip ${coll === k ? 'yellow' : 'panel2'}`} style={{ cursor: 'pointer' }} onClick={() => setColl(k)}>Trade with {k === 'usdc' ? 'USDC' : 'SOL'}</span>
            ))}
          </div>
          <AssetTabs on={asset} setOn={setAsset} counts={counts} />
        </div>
        <div className="pricecard" style={m ? { width: '100%' } : undefined}>
          <div className="row gap8" style={{ marginBottom: 10 }}><span className="dot" /><span className="kicker" style={{ fontSize: m ? 11 : 12 }}>Pyth · live · all assets</span></div>
          <PriceTicker compact={m} />
          <div className="footnote num" style={{ marginTop: 10 }}>{latest ? `Updated ${hms(latest)} UTC` : 'Reading Pyth…'}</div>
        </div>
      </div>
    </div>
  )

  return (
    <>
      {hero}
      <div className="toolbar">
        <div className={m ? 'col gap10' : 'row gap16'} style={m ? undefined : { alignItems: 'center' }}>
          <div className="seg">{(['all', ...HORIZON_ORDER] as const).map((k) => <span key={k} className={hz === k ? 'on' : ''} onClick={() => setHz(k)}>{k === 'all' ? 'All' : k.toUpperCase()}</span>)}</div>
          {m ? null : <span className="footnote">A winning share pays 1.00 {c.sym}. Prices move with the pm-AMM.</span>}
        </div>
        {m ? <span className="footnote">Prices in {c.sym}</span> : <span className="chip panel2" style={{ color: 'var(--color-lcd-green)' }}><Ico n="wallet" s={14} /> Burner wallet ready · no install</span>}
      </div>
      <div className="sec" style={{ marginTop: m ? 4 : 24 }}>
        <div className="sec-h"><div><div className="kicker">Trading now</div><h2 className="disp">Live rounds</h2></div><span className="footnote">{m ? 'Win share pays 1.00' : 'Trading closes 1 minute before the clock hits 0:00'}</span></div>
        {markets === null ? <div className="panel footnote" style={{ padding: 24 }}>Reading markets from Solana devnet…</div>
          : live.length ? <div className="live-grid">{live.map((x, i) => <LiveCard key={x.pda.toBase58()} x={x} m={m} i={i} />)}</div>
            : <div className="panel footnote" style={{ padding: 24 }}>{hz === '5m' && coll === 'sol' ? '5 minute rounds run on SOL in USDC only. Switch to USDC to trade them.' : hz === '5m' && asset !== 'all' && asset !== 'SOL' ? '5 minute rounds run on SOL only.' : hz === '1h' ? 'The next round is opening. New 1 hour rounds appear here within a minute of the top of the hour.' : 'Opening the next round for you, about a minute.'}</div>}
      </div>
      {next.length > 0 && (m ? (
        <>
          <div style={{ marginTop: 6 }}><div className="kicker">Queued</div><h2 className="disp">Up next</h2></div>
          <div className="panel" style={{ padding: '4px 16px' }}>
            {next.map((n) => <NextCard key={`${n.a.symbol}${n.h}`} {...n} m />)}
            <div className="mrow"><span className="footnote" style={{ fontSize: 12.5, lineHeight: '17px' }}><Ico n="oracle" s={13} c="#5c6066" /> The strike is the Pyth price of the asset when a round opens.</span></div>
          </div>
        </>
      ) : (
        <div className="sec">
          <div className="sec-h"><div><div className="kicker">Queued</div><h2 className="disp">Up next</h2></div><span className="footnote">Visible now, tradable when they open</span></div>
          <div className="tri">{next.map((n) => <NextCard key={`${n.a.symbol}${n.h}`} {...n} m={false} />)}</div>
        </div>
      ))}
      <div className={m ? '' : 'sec'}>
        <div className="sec-h" style={m ? { marginTop: 6 } : undefined}><div><div className="kicker">Settled by Pyth</div><h2 className="disp">Just resolved</h2></div><a className="mono green row gap6" style={{ fontSize: 12, letterSpacing: '.06em', cursor: 'pointer' }} onClick={() => go('/resolved')}>ALL RESOLVED <Ico n="ext" s={11} /></a></div>
        <div className="panel" style={{ padding: m ? '4px 16px' : '6px 20px' }}>
          {awaiting.map((x) => (
            <div key={x.pda.toBase58()} className={m ? 'mrow' : 'rrow'}>
              <span className="avatar" style={{ width: 40, height: 40, background: 'var(--color-lcd-panel2)' }}><Ico n="clock" s={14} c="#ff5e24" /></span>
              <div className="f1 col gap4"><span className="row gap8"><AssetIcon a={x.asset} size={18} /><span className="mono num" style={{ fontSize: 15 }}>{x.asset.symbol} · {tf(x.horizon)} · {windowText(x, false)}</span></span>
                <span className="footnote">Closed {hm(x.endTs)} UTC. Settling on the first Pyth print at or after close (latest print after 10 minutes, marked late).</span></div>
              <span className="pill band">Settling</span>
            </div>
          ))}
          {resolved.map((x) => <ResolvedRow key={x.pda.toBase58()} x={x} m={m} />)}
          {!resolved.length && !awaiting.length && <div className="rrow"><span className="footnote">No resolved rounds yet for this filter.</span></div>}
          {m ? null : <div className="rrow"><span className="footnote">Every result links to its Pyth price receipt.</span></div>}
        </div>
      </div>
      <Foot m={m} />
    </>
  )
}
