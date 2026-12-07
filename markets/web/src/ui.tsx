import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { K, I } from './design/kit'
import { ASSETS, type AssetInfo } from './lib/assets'
import { candles } from './lib/history'
import type { PorpsMarket } from './lib/markets'
import type { PythPrint } from './lib/pyth'
import { addrUrl, txUrl } from './lib/config'

export const Html = ({ h, className, style }: { h: string; className?: string; style?: CSSProperties }) => <span className={className} style={{ display: 'contents', ...style }} dangerouslySetInnerHTML={{ __html: h }} />
export const Ico = ({ n, s, c }: { n: string; s?: number; c?: string }) => <Html h={I[n](s, c)} />
export const Coin = ({ size, label = 'P', cls = '' }: { size: number; label?: string; cls?: string }) => <Html h={K.coin(size, label, cls)} />
export const AssetIcon = ({ a, size = 22 }: { a: AssetInfo; size?: number }) => <span className="asset" style={{ width: size, height: size, fontSize: Math.round(size * 0.46), color: a.tint }}>{a.glyph}</span>

/* ---------- formatting ---------- */
export const num = (n: number, d = 2) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
export const usd = (n: number, d = 2) => `$${num(n, d)}`
/** Display decimals for an asset price: SOL to the cent unless asked for the strike's 4 dp. */
export const pxd = (a: AssetInfo) => (a.dp >= 4 ? 2 : 2)
export const hm = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16)
export const hms = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 19)
export const day = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10)
export const windowText = (m: { startTs: number; endTs: number }, utc = true) => `${hm(m.startTs)} to ${hm(m.endTs)}${utc ? ' UTC' : ''}`
export const clock = (secs: number) => {
  if (secs <= 0) return '00:00'
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
export const short = (s: string, n = 6) => `${s.slice(0, n)}…${s.slice(-4)}`
export const tf = (h: string) => h.toUpperCase()
export const HORIZON_ORDER = ['5m', '15m', '30m', '45m', '1h']
export const HORIZON_SECS: Record<string, number> = { '5m': 300, '15m': 900, '30m': 1800, '45m': 2700, '1h': 3600 }
/** When the next clock-aligned window of this timeframe starts. */
export function nextWindowPhrase(h: string) {
  return h === '5m' ? 'the next 5 minute mark' : h === '15m' ? 'the next quarter hour' : h === '30m' ? 'the next half hour' : h === '45m' ? 'the next 45 minute mark' : h === '1h' ? 'the top of the hour' : 'the next window'
}
/** Human round id, e.g. BTC-15M-1430 (asset, horizon, open time UTC). */
export const roundId = (x: { asset: { symbol: string }; horizon: string; startTs: number }) => `${x.asset.symbol}-${tf(x.horizon)}-${hm(x.startTs).replace(':', '')}`
export const horizonSecs = (h: string) => HORIZON_SECS[h] ?? 900

/* ---------- shared parts (from the design's parts.js) ---------- */
const TFC: Record<string, string> = { '5M': 'var(--color-lcd-green)', '15M': 'var(--color-lcd-sky)', '30M': 'var(--color-lcd-yellow, #ffc500)', '45M': 'var(--color-lcd-purple, #c9a0ff)', '1H': 'var(--color-lcd-orange)' }
export const TF = ({ h }: { h: string }) => <span className="sticker" style={{ color: TFC[tf(h)] }}><Ico n="clock" s={12} /> {tf(h)}</span>

export function OddsRow({ up, big = false }: { up: number; big?: boolean }) {
  const down = 1 - up
  return (
    <div className="col gap8">
      <div className="row between mono" style={{ fontSize: big ? 14 : 13, letterSpacing: '.06em' }}>
        <span className="row gap6 green"><Ico n="up" s={big ? 13 : 12} /> UP <span className="num">{Math.round(up * 100)}%</span></span>
        <span className="label">Market odds</span>
        <span className="row gap6 red"><span className="num">{Math.round(down * 100)}%</span> DOWN <Ico n="down" s={big ? 13 : 12} /></span>
      </div>
      <div className="odds"><i className="u" style={{ width: `${up * 100}%` }} /><i className="d" style={{ width: `${down * 100}%` }} /></div>
    </div>
  )
}

export function Lead({ m, print }: { m: PorpsMarket; print?: PythPrint }) {
  if (!print) return null
  const d = print.usd - m.strike
  return d >= 0
    ? <span className="ribbon matcha"><Ico n="up" s={10} /> Up leads · <span className="num">+{num(d, 2)}</span></span>
    : <span className="ribbon red"><Ico n="down" s={10} /> Down leads · <span className="num">−{num(-d, 2)}</span></span>
}

export const Link = ({ children, href, small, onClick }: { children: ReactNode; href?: string; small?: boolean; onClick?: () => void }) => (
  <a className="plink" style={small ? { fontSize: 13 } : undefined} href={href} onClick={onClick} target={href?.startsWith('http') ? '_blank' : undefined} rel="noreferrer">{children} <Ico n="ext" s={small ? 10 : 12} /></a>
)
export const TxLink = ({ sig, children = 'View on Explorer', small = true }: { sig: string; children?: ReactNode; small?: boolean }) => <Link href={txUrl(sig)} small={small}>{children}</Link>
export const AddrLink = ({ a, children, small = true }: { a: string; children?: ReactNode; small?: boolean }) => <Link href={addrUrl(a)} small={small}>{children || short(a)}</Link>
export const Sec = ({ kicker, title }: { kicker: string; title: string }) => <div><div className="kicker">{kicker}</div><h2 className="disp sech">{title}</h2></div>
export const Ring = ({ size, left, total, text, color }: { size: number; left: number; total: number; text: string; color?: string }) => <Html h={K.ring(size, Math.max(left, 0), total, text, color ? { color } : {})} />

export function AssetTabs({ on, setOn, counts }: { on: string; setOn: (s: string) => void; counts?: Record<string, number> }) {
  return (
    <div className="asw">
      <span className={on === 'all' ? 'on' : ''} style={{ paddingLeft: 14 }} onClick={() => setOn('all')}>All</span>
      {ASSETS.map((a) => <span key={a.symbol} className={on === a.symbol ? 'on' : ''} onClick={() => setOn(a.symbol)}><AssetIcon a={a} />{a.symbol}{counts && counts[a.symbol] != null ? <em className="dim num" style={{ fontStyle: 'normal' }}>{counts[a.symbol]}</em> : null}</span>)}
    </div>
  )
}

export function useMedia() {
  const q = () => window.innerWidth < 900
  const [m, setM] = useState(q)
  useEffect(() => { const f = () => setM(q()); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  useEffect(() => { document.body.className = m ? 'm' : 'd' }, [m])
  return m
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

/**
 * Price chart for one round: 1-minute reference candles (Coinbase) from open until now or close,
 * with the live Pyth print as the last point and the Pyth strike as the dashed line.
 */
export function RoundChart({ asset, from, to, strike, print, height, id, kicker, grid = true, floor = true, padTop = 40, labelSide = 'right' }: {
  asset: AssetInfo; from: number; to: number; strike?: number; print?: PythPrint; height: number; id: string; kicker?: ReactNode; grid?: boolean; floor?: boolean; padTop?: number; labelSide?: 'left' | 'right'
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [pts, setPts] = useState<[number, number][]>([])
  useEffect(() => {
    let dead = false
    const load = () => candles(asset.coinbase, from - 60, to).then((p) => { if (!dead) setPts(p) }).catch(() => {})
    load()
    const i = to > Date.now() / 1000 ? setInterval(load, 30_000) : undefined
    return () => { dead = true; if (i) clearInterval(i) }
  }, [asset.coinbase, from, to])
  const series = pts.filter(([t]) => t <= to).map(([, v]) => v)
  if (print && to > Date.now() / 1000) series.push(print.usd)
  const svg = w > 0 && series.length >= 2
    ? (floor ? K.synth(w, Math.round(height * 0.6), { id: `${id}g` }) : '') + K.spark(series, w, height, { strike, strikeLabel: strike != null ? `STRIKE ${num(strike, asset.dp >= 4 ? 2 : 2)}` : undefined, id: `${id}s`, padTop, padBot: 16, labelSide, grid })
    : ''
  return (
    <div className="chart" ref={ref} style={{ height }}>
      {kicker && <div style={{ position: 'absolute', left: 14, top: 12, zIndex: 2 }} className="kicker">{kicker}</div>}
      {svg ? <Html h={svg} /> : <div className="footnote" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>Loading price history…</div>}
    </div>
  )
}

export const Foot = ({ m }: { m: boolean }) => (
  <div className="foot" style={{ marginTop: m ? 8 : 36 }}>
    Porps · Solana devnet · devnet USDC and SOL with no cash value · live data from chain · not financial advice
  </div>
)
