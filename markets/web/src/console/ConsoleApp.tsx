import { useEffect, useState, type ReactNode } from 'react'
import { useAppState } from '../state'
import { liveRounds, resolvedRounds } from '../lib/derive'
import { AssetIcon, Ico, num, tf, windowText } from '../ui'
import { go, useRoute } from '../router'
import { useAssetFilter } from '../screens/Markets'
import { usePositions } from '../screens/Positions'
import { Device, type KeySpec, type TradeSpec } from './Device'
import { MarketsLcd, useMarketsList } from './MarketsLcd'
import { TradeLcd, useTradeCalc } from './TradeLcd'
import { PositionsLcd } from './PositionsLcd'
import { ReceiptLcd, ResolvedListLcd, useResolvedList } from './ResolvedLcd'
import { MenuOverlay, StakeEditor, Tri } from './parts'
import { StakeProvider, useStake } from './stake'

type Mode = 'markets' | 'trade' | 'positions' | 'resolved' | 'receipt'
const MENU_OPTS = ['/markets', '/positions', '/resolved']

export function ConsoleApp() {
  return <StakeProvider><ConsoleInner /></StakeProvider>
}

function ConsoleInner() {
  const { path, query } = useRoute()
  const seg = path.split('/').filter(Boolean)
  const mode: Mode = seg[0] === 'trade' && seg[1] ? 'trade' : seg[0] === 'positions' ? 'positions' : seg[0] === 'resolved' ? 'resolved' : seg[0] === 'r' && seg[1] ? 'receipt' : 'markets'
  const { markets, allMarkets, now, trade, claim, coll } = useAppState()
  const { stake } = useStake()
  const [asset] = useAssetFilter()
  const [hz, setHz] = useState('all')
  const [menu, setMenu] = useState(false)
  const [menuCursor, setMenuCursor] = useState(0)
  const [focus, setFocus] = useState(0)
  const [side, setSide] = useState<'up' | 'down' | null>((query.get('side') as 'up' | 'down') || null)
  const [busy, setBusy] = useState(false)
  const qside = query.get('side')
  useEffect(() => { setSide((qside as 'up' | 'down') || null) }, [path, qside])
  useEffect(() => { setMenu(false); setFocus(0) }, [path])

  const ml = useMarketsList(hz, asset)
  const live = ml.live
  const positions = usePositions()
  const rl = useResolvedList(asset)
  const tradeX = mode === 'trade' ? (allMarkets || markets)?.find((k) => k.pda.toBase58() === seg[1]) : undefined
  const receiptX = mode === 'receipt' ? (allMarkets || markets)?.find((k) => k.pda.toBase58() === seg[1]) : undefined
  const calc = useTradeCalc(tradeX, side)

  const clamp = (n: number, len: number) => Math.max(0, Math.min(len - 1, n))
  const moveFocus = (d: 1 | -1, len: number) => setFocus((f) => clamp(Math.min(f, len - 1) + d, len))

  // ---- controls per mode ----
  let up: KeySpec = {}, down: KeySpec = {}, tr: TradeSpec = { label: 'TRADE', disabled: true }
  let hint: ReactNode = null, sub: ReactNode = null
  let dialDisabled = false
  const selLive = live[Math.min(focus, Math.max(0, live.length - 1))]

  if (menu) {
    up = { onPress: () => setMenuCursor((c) => clamp(c - 1, 3)), sub: 'Prev' }
    down = { onPress: () => setMenuCursor((c) => clamp(c + 1, 3)), sub: 'Next' }
    tr = { label: 'OPEN', onPress: () => { setMenu(false); go(MENU_OPTS[menuCursor]) } }
    hint = <>MENU: pick a view.</>
    sub = <span><Tri s={9} /> <Tri s={9} down /> move · TRADE opens · MENU closes</span>
    dialDisabled = true
  } else if (mode === 'markets') {
    const canPick = !!selLive && selLive.endTs - now > 60
    up = { disabled: !canPick, sub: selLive ? marketPx(selLive, now, 'up') : '', onPress: () => selLive && go(`/trade/${selLive.pda.toBase58()}?side=up`) }
    down = { disabled: !canPick, sub: selLive ? marketPx(selLive, now, 'down') : '', onPress: () => selLive && go(`/trade/${selLive.pda.toBase58()}?side=down`) }
    tr = { label: 'TRADE', disabled: !selLive, onPress: () => selLive && go(`/trade/${selLive.pda.toBase58()}`) }
    hint = selLive ? <>{selLive.asset.symbol} {tf(selLive.horizon)} selected. Press <Tri s={11} /> or <Tri s={11} down c="#f34646" /> to call it</> : hz === '5m' && coll === 'sol' ? '5 minute rounds run on SOL in USDC only' : <>Opening the next round for you, about a minute</>
    sub = <><span className="chip live">Live</span><span>Dial sets stake</span></>
  } else if (mode === 'trade') {
    const closed = !calc || calc.halted
    up = { picked: side === 'up', disabled: closed || busy, sub: side === 'up' && calc ? `Picked · ${calc.s.price.toFixed(2)}` : calc ? calc.s.price.toFixed(2) : '', onPress: () => setSide('up') }
    down = { picked: side === 'down', disabled: closed || busy, sub: side === 'down' && calc ? `Picked · ${(1 - calc.s.price).toFixed(2)}` : calc ? (1 - calc.s.price).toFixed(2) : '', onPress: () => setSide('down') }
    tr = {
      label: closed ? 'CLOSED' : 'TRADE', disabled: !calc?.can || busy, busy,
      onPress: async () => { if (!tradeX || !side || !calc) return; setBusy(true); const ok = await trade(tradeX, side, stake); setBusy(false); if (ok) go('/positions') },
    }
    dialDisabled = closed || busy
    if (!tradeX) hint = 'Round not found'
    else if (busy) hint = <>Sending your <Tri s={11} down={side === 'down'} /> {side === 'up' ? 'Up' : 'Down'} call. Keep this tab open</>
    else if (closed) hint = <>Trading closed. Settles at {new Date(tradeX.endTs * 1000).toISOString().slice(11, 19)} UTC</>
    else if (!side) hint = <>Press <Tri s={11} /> Up or <Tri s={11} down c="#f34646" /> Down to call {tradeX.asset.symbol} in {tf(tradeX.horizon)}</>
    else hint = <><Tri s={11} down={side === 'down'} c={side === 'down' ? '#f34646' : undefined} /> {side === 'up' ? 'Up' : 'Down'} picked. Pays if {tradeX.asset.symbol} ends {side === 'up' ? 'at or above' : 'below'} ${num(tradeX.strike, 2)}</>
    sub = busy ? <><span className="chip panel2" style={{ fontSize: 10, padding: '2px 8px' }}>Pending</span><span>Keys locked until devnet confirms</span></>
      : closed ? <><span className="chip panel2" style={{ fontSize: 10, padding: '2px 8px' }}>Closed</span><span>Pyth settles the round</span></>
        : <><span className="chip live">Live</span><span>{calc && calc.stake > calc.bal ? `Not enough ${tradeX?.coll.sym ?? ''}` : `Stake ${num(stake, tradeX?.coll.dp ?? 2)} ${tradeX?.coll.sym ?? ''}${side && calc ? ` · ${num(calc.shares, 2)} shares` : ''}`}</span></>
  } else if (mode === 'positions') {
    const p = positions[Math.min(focus, Math.max(0, positions.length - 1))]
    up = { sub: 'Prev', disabled: !positions.length, label: 'Previous row', onPress: () => moveFocus(-1, positions.length) }
    down = { sub: 'Next', disabled: !positions.length, label: 'Next row', onPress: () => moveFocus(1, positions.length) }
    dialDisabled = true
    if (!positions.length) { tr = { label: 'MARKETS', onPress: () => go('/markets') }; hint = <>No positions yet. Press MARKETS to pick a round</> }
    else if (p?.kind === 'won') { tr = { label: 'CLAIM', claim: true, onPress: () => p.holding && claim([p.holding]) }; hint = <>{p.m.asset.symbol} {tf(p.m.horizon)} won. Press CLAIM to collect {num(p.shares, p.m.coll.dp)} {p.m.coll.sym}</> }
    else { tr = { label: 'OPEN', disabled: !p, onPress: () => p && go(p.m.account.resolved ? `/r/${p.m.pda.toBase58()}` : `/trade/${p.m.pda.toBase58()}`) }; hint = p ? <>{p.m.asset.symbol} {tf(p.m.horizon)} · {p.kind === 'open' ? 'open position' : p.kind}</> : null }
    sub = <span><Tri s={9} /> <Tri s={9} down /> move between rows · devnet</span>
  } else if (mode === 'resolved') {
    // Waiting (settling) rows are listed above the settled ones, so keys step through both.
    const list = [...rl.waiting, ...rl.list]
    const x = list[Math.min(focus, Math.max(0, list.length - 1))]
    const settled = !!x?.account.resolved
    up = { sub: 'Newer', disabled: !list.length, onPress: () => moveFocus(-1, list.length) }
    down = { sub: 'Older', disabled: !list.length, onPress: () => moveFocus(1, list.length) }
    tr = { label: 'OPEN', disabled: !x || !settled, onPress: () => x && settled && go(`/r/${x.pda.toBase58()}`) }
    dialDisabled = true
    hint = x ? (settled ? <>{x.asset.symbol} {tf(x.horizon)} · {x.account.winningSide === 1 ? 'Up' : 'Down'} won. TRADE opens its receipt</> : <>{x.asset.symbol} {tf(x.horizon)} closed and is settling on Pyth</>) : 'No resolved rounds yet'
    sub = <span><Tri s={9} /> <Tri s={9} down /> newer / older</span>
  } else if (mode === 'receipt') {
    const list = rl.list
    const idx = receiptX ? list.findIndex((m) => m.pda === receiptX.pda) : -1
    const newer = idx > 0 ? list[idx - 1] : undefined
    const older = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : undefined
    up = { sub: 'Newer', disabled: !newer, onPress: () => newer && go(`/r/${newer.pda.toBase58()}`) }
    down = { sub: 'Older', disabled: !older, onPress: () => older && go(`/r/${older.pda.toBase58()}`) }
    const nextLive = receiptX ? liveRounds(markets || [], now).filter((m) => m.asset.symbol === receiptX.asset.symbol && m.horizon === receiptX.horizon).sort((a, b) => a.endTs - b.endTs)[0] : undefined
    tr = { label: 'TRADE', disabled: !nextLive, onPress: () => nextLive && go(`/trade/${nextLive.pda.toBase58()}`) }
    dialDisabled = true
    if (receiptX) { const u = receiptX.account.winningSide === 1; hint = <>{receiptX.asset.symbol} {tf(receiptX.horizon)}: {u ? 'Up' : 'Down'} won</> }
    sub = <span><Tri s={9} /> <Tri s={9} down /> newer / older · TRADE: next live round</span>
  }

  // Keyboard on desktop: arrows, Enter, M, H
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      if (e.key === 'ArrowUp') { e.preventDefault(); if (!up.disabled) up.onPress?.() }
      else if (e.key === 'ArrowDown') { e.preventDefault(); if (!down.disabled) down.onPress?.() }
      else if (e.key === 'Enter') { if (!tr.disabled && !tr.busy) tr.onPress?.() }
      else if (e.key === 'm' || e.key === 'M') setMenu((v) => !v)
      else if (e.key === 'h' || e.key === 'H') go('/')
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  })

  let lcd: ReactNode
  if (menu) lcd = <MenuOverlay cursor={menuCursor} setCursor={setMenuCursor} />
  else if (mode === 'markets') lcd = <MarketsLcd hz={hz} setHz={setHz} focus={focus} setFocus={setFocus} />
  else if (mode === 'trade') lcd = tradeX && calc ? <TradeLcd x={tradeX} side={side} calc={calc} busy={busy} /> : <div className="footnote" style={{ padding: 16 }}>{markets ? 'Round not found.' : 'Reading the round from Solana devnet…'}</div>
  else if (mode === 'positions') lcd = <PositionsLcd focus={focus} setFocus={setFocus} />
  else if (mode === 'resolved') lcd = <ResolvedListLcd focus={focus} setFocus={setFocus} />
  else lcd = receiptX ? (receiptX.account.resolved ? <ReceiptLcd x={receiptX} /> : <div className="footnote" style={{ padding: 16 }}>This round has not settled yet.</div>) : <div className="footnote" style={{ padding: 16 }}>{markets ? 'Round not found.' : 'Reading the round from Solana devnet…'}</div>
  if (mode !== 'trade') lcd = <>{lcd}<StakeEditor /></>

  return (
    <div className="con-desk">
      <SideLeft />
      <Device hint={hint} sub={sub} up={up} down={down} trade={tr} dialDisabled={dialDisabled} menuOpen={menu} onMenu={() => setMenu((v) => !v)}>{lcd}</Device>
      <SideRight mode={mode} tradeX={tradeX} side={side} />
    </div>
  )
}

function marketPx(x: { account: Parameters<typeof import('../lib/pm-amm-helpers').marketState>[0] }, now: number, side: 'up' | 'down') {
  const s = marketStateOf(x.account, now)
  return (side === 'up' ? s.price : 1 - s.price).toFixed(2)
}
import { marketState as marketStateOf } from '../lib/pm-amm-helpers'
import type { PorpsMarket } from '../lib/markets'

function SideLeft() {
  const { prints, markets, now } = useAppState()
  const live = liveRounds(markets || [], now)
  return (
    <div className="con-side-l col gap16">
      <div className="panel dpan">
        <div className="row gap8"><span className="dot" /><span className="kicker">Pyth · live · SOL, BTC, ETH</span></div>
        {['SOL', 'BTC', 'ETH'].map((sym) => {
          const p = prints[sym]
          const r = live.find((x) => x.asset.symbol === sym && x.horizon === '1h') || live.find((x) => x.asset.symbol === sym)
          const mv = p && r ? p.usd - r.strike : null
          const a = r?.asset
          return (
            <div className="trow2" key={sym}>
              {a ? <AssetIcon a={a} size={22} /> : <span />}
              <b>{sym}</b><span className="num">{p ? `$${num(p.usd, 2)}` : '…'}</span>
              {mv != null ? <span className={`num ${mv >= 0 ? '' : 'red'}`}><Tri s={9} down={mv < 0} /> {mv >= 0 ? '+' : '−'}{num(Math.abs(mv), 2)}</span> : <span className="num dim">±{p ? num(p.conf, 2) : '…'}</span>}
            </div>
          )
        })}
        <div className="footnote" style={{ fontSize: 12 }}>Move since the current 1H strike. Chart: Coinbase 1m reference. Pyth settles.</div>
      </div>
      <div className="panel dpan">
        <div className="kicker">The console keys</div>
        <div className="lg"><span className="lk up"><Tri s={9} c="#06200f" /> UP</span><span>Pick Up. Pays if the price ends <b>at or above</b> the strike. Key: ↑</span></div>
        <div className="lg"><span className="lk dn"><Tri s={9} down c="#fff" /> DOWN</span><span>Pick Down. Pays if it ends <b>below</b> the strike. Key: ↓</span></div>
        <div className="lg"><span className="lk wh">STAKE</span><span>Dial steps 5 · 10 · 25 · 50 USDC (or 0.05 to 0.5 SOL). Scroll, drag, or [ and ]</span></div>
        <div className="lg"><span className="lk rd">TRADE</span><span>Confirm the call. Becomes CLAIM on a won position. Key: Enter</span></div>
        <div className="lg"><span className="lk pl">MENU</span><span>Markets, Positions, Resolved. Key: M</span></div>
        <div className="lg"><span className="lk pl">HOME</span><span>Back to the landing page. Key: H</span></div>
      </div>
    </div>
  )
}

function SideRight({ mode, tradeX, side }: { mode: Mode; tradeX?: PorpsMarket; side: 'up' | 'down' | null }) {
  const { markets, now } = useAppState()
  const { stake } = useStake()
  const calc = useTradeCalc(tradeX, side)
  if (mode === 'trade' && tradeX && calc) {
    const c = tradeX.coll
    return (
      <div className="con-side-r col gap16">
        <div className="panel dpan">
          <div className="kicker">Ticket · {c.sym}</div>
          <div className="prow2"><span className="footnote">Side</span><b>{side ? (side === 'up' ? 'Up' : 'Down') : 'Not picked'}</b></div>
          <div className="prow2"><span className="footnote">Stake</span><b className="num">{num(stake, c.dp)} {c.sym}</b></div>
          <div className="prow2"><span className="footnote">Shares</span><b className="num">{side ? num(calc.shares, 2) : '—'}</b></div>
          <div className="prow2"><span className="footnote">Avg price</span><b className="num">{calc.avg ? calc.avg.toFixed(3) : '—'}</b></div>
          <div className="prow2"><span className="footnote">Fee · 2%</span><b className="num">{side ? `${num(calc.fee, c.dp)} ${c.sym}` : '—'}</b></div>
          <div className="prow2"><span className="footnote">Payout if correct</span><b className="num">{side ? `${num(calc.shares, 2)} ${c.sym}` : '—'}</b></div>
          <div className="footnote" style={{ fontSize: 12 }}>Fee from the live pool quote. 1.00 {c.sym} per winning share.</div>
        </div>
        <div className="panel dpan">
          <div className="kicker">Rules</div>
          <div className="footnote" style={{ fontSize: 13, lineHeight: '19px' }}>Up wins if {tradeX.asset.symbol} ends at or above ${num(tradeX.strike, 2)}. Down wins below it. The first Pyth print at or after close settles it. Trading halts 60 s before close.</div>
        </div>
      </div>
    )
  }
  const live = liveRounds(markets || [], now)
  const next = live.map((x) => ({ x, start: x.endTs })).sort((a, b) => a.start - b.start).slice(0, 3)
  const res = resolvedRounds(markets || []).slice(0, 3)
  return (
    <div className="con-side-r col gap16">
      <div className="panel dpan">
        <div className="kicker">Up next</div>
        {next.map(({ x }) => <div className="trow2" key={x.pda.toBase58()}><AssetIcon a={x.asset} size={18} /><b>{x.asset.symbol} {tf(x.horizon)}</b><span className="footnote">{new Date(x.endTs * 1000).toISOString().slice(11, 16)} UTC</span><span className="pill neutral" style={{ fontSize: 11 }}>After this round</span></div>)}
        {!next.length && <div className="footnote">Opening the next round for you, about a minute.</div>}
      </div>
      <div className="panel dpan">
        <div className="kicker">Just resolved</div>
        {res.map((x) => { const u = x.account.winningSide === 1; return <div className="trow2" key={x.pda.toBase58()} style={{ cursor: 'pointer' }} onClick={() => go(`/r/${x.pda.toBase58()}`)}><span className={`avatar ${u ? 'up' : 'down'}`} style={{ width: 30, height: 30 }}><Tri s={11} down={!u} c="#312f27" /></span><b>{x.asset.symbol} {tf(x.horizon)}</b><span className="footnote">{windowText(x, false)}</span><span className={`pill ${u ? 'win' : 'lose'}`} style={{ fontSize: 11 }}>{u ? 'Up' : 'Down'}</span></div> })}
        <div className="footnote" style={{ fontSize: 12 }}>Every result links to its Pyth receipt.</div>
      </div>
    </div>
  )
}
