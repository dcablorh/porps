import { useState } from 'react'
import { useAppState } from '../state'
import { ASSETS } from '../lib/assets'
import { liveRounds, resolvedRounds } from '../lib/derive'
import { K } from '../design/kit'
import { AddrLink, AssetIcon, Foot, Html, Ico, num, Sec, short, TF, TxLink, windowText, roundId } from '../ui'
import { BUILDER } from '../lib/config'
import { go } from '../router'

const n0 = (v: number) => v.toLocaleString('en-US')

function bars(vals: number[], labels: string[], w: number, h: number, m: boolean, unit: string) {
  const L = 52, R = 8, T = 40, B = 28
  const max0 = Math.max(1, ...vals)
  const mag = 10 ** Math.floor(Math.log10(max0)), max = Math.ceil(max0 / mag) * mag
  const cw = w - L - R, ch = h - T - B, n = Math.max(vals.length, 1), slot = cw / n, bw = Math.min(slot * 0.62, 60)
  let g = '', b = '', x = ''
  ;[0, max / 3, (2 * max) / 3, max].forEach((v) => { const y = T + ch - (v / max) * ch; g += `<line x1="${L}" x2="${w - R}" y1="${y}" y2="${y}" stroke="rgba(233,255,243,.16)" stroke-dasharray="2 4"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" font-family="Chakra Petch" font-weight="600" font-size="11" fill="#8aa398">${v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : +v.toFixed(v < 10 ? 1 : 0)}</text>` })
  vals.forEach((v, i) => {
    const bh = (v / max) * ch, bx = L + i * slot + (slot - bw) / 2, by = T + ch - bh, last = i === n - 1
    b += `<rect x="${bx}" y="${by}" width="${bw}" height="${Math.max(bh, 1)}" rx="5" fill="${last ? '#ffd23a' : '#3dff9a'}" fill-opacity="${last ? 1 : 0.78}"/>`
    if (!m || i % 2 === 0 || last) x += `<text x="${bx + bw / 2}" y="${h - 8}" text-anchor="middle" font-family="Chakra Petch" font-weight="600" font-size="${m ? 10 : 11}" fill="${last ? '#ffd23a' : '#8aa398'}">${labels[i]}</text>`
  })
  if (vals.length) {
    const i = n - 1, bx = L + i * slot + slot / 2, by = T + ch - (vals[i] / max) * ch
    const tw = m ? 150 : 176, tx = Math.min(w - R - tw, Math.max(L, bx - tw / 2)), ty = Math.max(4, by - 52)
    x += `<g><rect x="${tx}" y="${ty}" width="${tw}" height="40" rx="10" fill="#17201d" stroke="rgba(61,255,154,.45)"/><text x="${tx + 12}" y="${ty + 16}" font-family="Chakra Petch" font-weight="600" font-size="10.5" letter-spacing=".6" fill="#8aa398">${labels[i].toUpperCase()} · SO FAR</text><text x="${tx + 12}" y="${ty + 32}" font-family="Chakra Petch" font-weight="700" font-size="14" fill="#e9fff3">${num(vals[i], unit ? 2 : 0)} ${unit}</text></g>`
  }
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;inset:0">${g}${b}${x}</svg>`
}

export function StatsScreen({ m }: { m: boolean }) {
  const { stats, markets, now } = useAppState()
  const [metric, setMetric] = useState<'volume' | 'trades' | 'users'>('volume')
  const [range, setRange] = useState(14)
  const [w, setW] = useState(0)
  if (!stats) return <div className="panel footnote" style={{ padding: 24, marginTop: 24 }}>Reading traction from chain…</div>
  const ms = markets || []
  const resolved = resolvedRounds(ms)
  const upWins = resolved.filter((x) => x.account.winningSide === 1).length
  const upPct = resolved.length ? Math.round((upWins / resolved.length) * 100) : 0
  const h1 = stats.byHorizon['1h']?.volume || 0, m15 = stats.byHorizon['15m']?.volume || 0
  const hPct = h1 + m15 ? Math.round((h1 / (h1 + m15)) * 100) : 0
  const days = stats.days.slice(-range)
  const vals = days.map((d) => d[metric])
  const labels = days.map((d) => new Date(d.day + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }))
  const l24 = stats.last24
  const card = (icon: string, label: string, val: string, unit: string, delta: string) => (
    <div className="panel stat-card"><span className="label row gap6"><Ico n={icon} s={12} /> {label}</span><span className="big num">{val}{unit ? <> <span className="mono dim nu" style={{ fontSize: m ? 12 : 14 }}>{unit}</span></> : null}</span><span className="footnote num" style={{ fontSize: 13 }}><span className="green">+{delta}</span> last 24h</span></div>
  )
  const byMarket = Object.entries(stats.byMarket).map(([pda, a]) => ({ pda, a, x: ms.find((k) => k.pda.toBase58() === pda) })).filter((r) => r.x).sort((p, q) => q.a.volume - p.a.volume).slice(0, 5)
  const rk = ['var(--color-lcd-yellow)', 'var(--color-lcd-sky)', 'var(--color-lcd-pink)', 'var(--color-lcd-dim)', 'var(--color-lcd-dim)']
  const split = (title: string, aL: string, aV: number, aC: string, bL: string, bC: string, empty?: string) => (
    <div className="col gap10"><div className="label">{title}</div>
      {empty ? <><div className="footnote" style={{ fontSize: 13 }}>{empty}</div><div className="splitbar"><i style={{ width: '100%', background: 'var(--color-lcd-line)' }} /></div></>
        : <><div className="row between mono" style={{ fontSize: 13, letterSpacing: '.06em' }}><span style={{ color: aC }}>{aL} <span className="num">{aV}%</span></span><span style={{ color: bC }}><span className="num">{100 - aV}%</span> {bL}</span></div><div className="splitbar"><i style={{ width: `${aV}%`, background: aC }} /><i style={{ width: `${100 - aV}%`, background: bC }} /></div></>}</div>
  )
  const assetRows = ASSETS.map((a) => ({ a, s: stats.byAsset[a.symbol] || { users: 0, trades: 0, volume: 0, fees: 0 }, mk: stats.marketsByAsset[a.symbol] || 0 }))
  const assetTable = m ? (
    <div className="panel" style={{ padding: '18px 16px' }}><div className="sec-h" style={{ marginBottom: 6 }}><Sec kicker="By asset · live from chain" title="Per asset" /></div>
      {assetRows.map(({ a, s, mk }) => <div className="arow-m" key={a.symbol}><div className="row gap10"><AssetIcon a={a} size={28} /><span className="disp" style={{ fontSize: 20 }}>{a.symbol}</span><span className="footnote">{mk} rounds</span></div>
        <div className="pgrid">{[['Traders', n0(s.users)], ['Trades', n0(s.trades)], ['Volume', `${num(s.volume, 2)} mUSDC`], ['Fees', `${num(s.fees, 2)} mUSDC`]].map(([l, v]) => <div className="cell" key={l}><span className="label">{l}</span><span className="v">{v}</span></div>)}</div></div>)}
      <div className="footnote" style={{ fontSize: 12.5, lineHeight: '18px', paddingTop: 8 }}>Trades, volume and fees sum to the totals above. Traders can appear in more than one asset.</div></div>
  ) : (
    <div className="panel" style={{ padding: '24px 28px 16px' }}><div className="row between" style={{ alignItems: 'flex-end', marginBottom: 14 }}><Sec kicker="By asset · live from chain" title="Per asset" /><span className="footnote">Trades, volume and fees sum to the totals. Traders can appear in more than one asset.</span></div>
      <table className="atable">
        <thead><tr><th>Asset</th><th className="r">Rounds</th><th className="r">Traders</th><th className="r">Trades</th><th className="r">Volume · <span className="nu">mUSDC</span></th><th className="r">Fees · <span className="nu">mUSDC</span></th></tr></thead>
        <tbody>{assetRows.map(({ a, s, mk }) => <tr key={a.symbol}><td><span className="row gap10"><AssetIcon a={a} size={28} /><span>{a.symbol}</span></span></td><td className="r">{mk}</td><td className="r">{n0(s.users)}</td><td className="r">{n0(s.trades)}</td><td className="r">{num(s.volume, 2)}</td><td className="r">{num(s.fees, 2)}</td></tr>)}</tbody>
        <tfoot><tr><td>Total</td><td className="r">{n0(stats.markets)}</td><td className="r dim">{n0(stats.users)} users</td><td className="r">{n0(stats.trades)}</td><td className="r">{num(stats.volume, 2)}</td><td className="r">{num(stats.fees, 2)}</td></tr></tfoot>
      </table></div>
  )
  const chartP = (
    <div className="plate" style={{ padding: m ? 16 : 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="row between" style={{ alignItems: 'flex-end', gap: 12, ...(m ? { flexDirection: 'column', alignItems: 'stretch' } : {}) }}><Sec kicker="Per day · UTC" title={`${metric[0].toUpperCase()}${metric.slice(1)} over time`} />
        <div className="seg">{(['volume', 'trades', 'users'] as const).map((k) => <span key={k} className={metric === k ? 'on' : ''} onClick={() => setMetric(k)}>{k[0].toUpperCase() + k.slice(1)}</span>)}</div></div>
      <div className="seg" style={{ alignSelf: 'flex-start' }}>{[7, 14, 30].map((d) => <span key={d} className={range === d ? 'on' : ''} onClick={() => setRange(d)}>{d}D</span>)}</div>
      <div className="chart" ref={(el) => { if (el && el.clientWidth !== w) setW(el.clientWidth) }} style={{ height: m ? 240 : 340, borderRadius: 16 }}>
        {days.length ? (w > 0 && <Html h={K.synth(w, (m ? 240 : 340) * 0.5, { id: 'vg', opacity: 0.14 }) + bars(vals, labels, w, m ? 240 : 340, m, metric === 'volume' ? 'mUSDC' : '')} />) : <div className="footnote" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>No outside trades yet. The first one shows up here within a minute.</div>}
      </div>
      <div className="row gap16 footnote" style={{ fontSize: 13 }}><span className="row gap8"><i style={{ width: 12, height: 12, borderRadius: 4, background: '#3dff9a', display: 'inline-block' }} />{metric === 'volume' ? 'Volume, mUSDC' : metric === 'trades' ? 'Trades' : 'Unique wallets'}</span><span className="row gap8"><i style={{ width: 12, height: 12, borderRadius: 4, background: '#ffd23a', display: 'inline-block' }} />Today so far</span></div>
    </div>
  )
  const side = (
    <div className="panel" style={{ padding: m ? 18 : 24, display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="disp" style={{ fontSize: 22, lineHeight: 1 }}>Rounds</div>
      <div className="col" style={{ gap: 0 }}><div className="kv"><span className="dim">Markets created</span><span className="mono num">{n0(ms.length || stats.markets)}</span></div><div className="kv"><span className="dim">Resolved by Pyth</span><span className="mono num">{n0(resolved.length)}</span></div><div className="kv"><span className="dim">Open now</span><span className="mono num">{liveRounds(ms, now).length}</span></div></div>
      {split('Outcomes', 'UP', upPct, '#3dff9a', 'DOWN', '#ff4d4d', resolved.length ? undefined : 'No resolved rounds yet')}
      {split('Volume by round', '1H', hPct, '#ff8a3d', '15M', '#3dd8ff', h1 + m15 ? undefined : 'No outside volume yet')}
      <div className="footnote" style={{ fontSize: 12.5, lineHeight: '18px' }}>Fees are the 2% pm-AMM fee paid on each trade's mUSDC leg, read from the transaction. Mock USDC has no cash value.</div>
    </div>
  )
  const topP = (
    <div className="panel" style={{ padding: m ? '18px 16px 8px' : '24px 28px 12px' }}>
      <div className="row between" style={{ alignItems: 'flex-end', marginBottom: m ? 6 : 14 }}><Sec kicker="All time" title="Top markets" />{m ? null : <span className="footnote">By volume, mUSDC</span>}</div>
      {!byMarket.length && <div className="footnote" style={{ padding: '12px 0' }}>No outside trades yet.</div>}
      {byMarket.length > 0 && !m && <div className="trow" style={{ padding: '0 0 10px', border: 0 }}><span /><span className="label">Market</span><span className="label">Volume</span><span className="label">Trades</span><span className="label">Result</span></div>}
      {byMarket.map(({ pda, a, x }, i) => {
        const res = x!.account.resolved ? (x!.account.winningSide === 1 ? <span className="pill win"><Ico n="up" s={9} /> Up</span> : <span className="pill lose"><Ico n="down" s={9} /> Down</span>) : <span className="pill neutral">{x!.endTs > now ? 'Live' : 'Settling'}</span>
        return (
          <div className="trow" key={pda} style={{ cursor: 'pointer' }} onClick={() => go(x!.account.resolved ? `/r/${pda}` : `/trade/${pda}`)}>
            <span className="coin" style={{ width: 36, height: 36, fontSize: 15, background: rk[i] }}>{i + 1}</span>
            <div className="col gap4"><span className="row gap8"><AssetIcon a={x!.asset} size={20} /><TF h={x!.horizon} /><span className="mono num" style={{ fontSize: 15 }}>{windowText(x!, false)}</span></span><span className="footnote num" style={{ fontSize: 12.5 }}>{roundId(x!)} · strike ${num(x!.strike, 2)}</span></div>
            <span className="mono num" style={{ fontSize: 16 }}>{num(a.volume, 2)} <span className="dim nu" style={{ fontSize: 12 }}>mUSDC</span></span><span className="mono num" style={{ fontSize: 16 }}>{a.trades}</span>{res}
          </div>
        )
      })}
    </div>
  )
  const recent = (
    <div className="panel" style={{ padding: m ? '18px 16px 8px' : '24px 28px 12px' }}>
      <div className="row between" style={{ alignItems: 'flex-end', marginBottom: 10 }}><Sec kicker="Live feed" title="Latest trades" /></div>
      {stats.recent.slice(0, 10).map((t) => (
        <div className="kv" key={t.sig}><span className="row gap8"><span className={`pill ${t.side === 'up' ? 'win' : 'lose'}`}><Ico n={t.side} s={9} /> {t.kind === 'buy' ? 'Buy' : 'Sell'} {t.side === 'up' ? 'Up' : 'Down'}</span><span className="mono">{t.asset} {t.horizon}</span><span className="footnote">{short(t.trader, 4)}</span></span><span className="row gap8 mono num">{num(t.usdc, 2)} mUSDC <TxLink sig={t.sig}>{new Date(t.ts * 1000).toISOString().slice(11, 16)}</TxLink></span></div>
      ))}
      {!stats.recent.length && <div className="footnote" style={{ padding: '12px 0' }}>No outside trades yet.</div>}
    </div>
  )
  const head = (
    <div className="row between" style={{ alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
      <div className="col gap8"><div className="kicker">Porps on Solana devnet</div><h1 className="disp" style={{ fontSize: m ? 34 : 48, lineHeight: 1 }}>Traction</h1></div>
      <span className="chip panel2"><span className="dot" />Live from chain · {new Date(stats.updatedAt * 1000).toISOString().slice(11, 16)} UTC</span>
    </div>
  )
  const note = <div className="footnote" style={{ fontSize: 13, lineHeight: '19px' }}>Every number here is read from Solana devnet. Each Porps trade pays its creator fee into the Porps keeper's mUSDC account (<AddrLink a={BUILDER.toBase58()} />), so that account's history lists every trade. Users are unique trading wallets; team test wallets are excluded ({stats.internalTrades} internal trades). All amounts are mock USDC.</div>
  return (
    <div className="col gap24" style={{ marginTop: m ? 0 : 28 }}>
      {head}
      <div className="sgrid">{card('users', 'Users', n0(stats.users), '', n0(l24.users))}{card('ticket', 'Trades', n0(stats.trades), '', n0(l24.trades))}{card('bars', 'Volume', num(stats.volume, 2), 'mUSDC', num(l24.volume, 2))}{card('pool', 'Fees', num(stats.fees, 2), 'mUSDC', num(l24.fees, 2))}</div>
      {assetTable}
      {m ? <>{chartP}{side}</> : <div className="sgrid2">{chartP}{side}</div>}
      {topP}{recent}{note}<Foot m={m} />
    </div>
  )
}
