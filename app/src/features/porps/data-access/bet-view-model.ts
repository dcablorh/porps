/**
 * Pure mapping from on-chain positions / indexed history to row view models.
 * Keeps the UI dumb so the final designs can be dropped in without touching data code.
 */
import type { PositionWithAddress } from './use-porps-positions'
import type { BetHistoryEntry } from './use-bet-history'
import { formatPlay } from './play-units'

const ASSETS = ['SOL', 'BTC']
/** Pyth SOL/USD and BTC/USD both use exponent -8. */
const PRICE_EXPO = 1e-8
const fmtPrice = (raw: bigint | string | undefined) =>
  raw === undefined
    ? '—'
    : (Number(raw) * PRICE_EXPO).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })

export interface LiveBetRow {
  key: string
  position: string
  user: string
  assetIndex: number
  title: string
  detail: string
  secondsLeft: number
  progress: number
  pill: { label: string; tone: 'win' | 'lose' | 'band' | 'neutral' }
  stakeToPayout: string
  /** Expired and still open for a while: offer the manual settle fallback. */
  canSettle: boolean
  accent: 'ink' | 'magenta'
}

export interface SettledBetRow {
  key: string
  title: string
  detail: string
  amount: string
  tone: 'up' | 'down' | 'neutral'
  avatar: { glyph: string; tone: 'up' | 'down' | 'lucky' | 'neutral' }
  settleSig?: string
}

function title(
  mode: number | undefined,
  direction: number | undefined,
  asset: number | undefined,
  extra: {
    durationSecs?: number
    bandPct?: number
    leverage?: number
  },
) {
  const a = ASSETS[asset ?? 0] ?? `#${asset}`
  const dur = extra.durationSecs
    ? ` · ${extra.durationSecs < 120 ? `${extra.durationSecs}S` : `${Math.round(extra.durationSecs / 60)}M`}`
    : ''
  switch (mode) {
    case 1:
      return `RANGE · ${a}${extra.bandPct ? ` · ±${extra.bandPct.toFixed(2)}%` : dur}`
    case 2:
      return `LUCKY ${direction === 1 ? '▼' : '▲'} · ${a}${dur}`
    case 3:
      return `MOONSHOT ${extra.leverage ?? ''}X ${direction === 1 ? 'SHORT' : 'LONG'} · ${a}`
    default:
      return `${direction === 1 ? '▼ DOWN' : '▲ UP'} · ${a}${dur}`
  }
}

export function toLiveRow(
  p: PositionWithAddress,
  livePrice: number | undefined,
  nowSecs: number,
  hasKeeper: boolean,
): LiveBetRow {
  const expiry = Number(p.expiry)
  const opened = Number(p.openedAt)
  const total = Math.max(1, expiry - opened)
  const secondsLeft = Math.max(0, expiry - nowSecs)
  const price = livePrice
  const strike = Number(p.strike) * PRICE_EXPO
  const lower = Number(p.lower) * PRICE_EXPO
  const upper = Number(p.upper) * PRICE_EXPO
  const leverage = p.ext[0]
  let pill: LiveBetRow['pill'] = { label: 'LIVE', tone: 'neutral' }
  let detail = `ENTRY ${fmtPrice(p.openPrice)}${price ? ` · NOW ${price.toFixed(2)}` : ''}`
  if (p.status === 4) {
    pill = { label: 'SPINNING…', tone: 'neutral' }
  } else if (secondsLeft === 0) {
    pill = { label: 'SETTLING…', tone: 'neutral' }
  } else if (price) {
    if (p.mode === 1) {
      const inside = price >= lower && price <= upper
      pill = inside ? { label: 'IN BAND', tone: 'band' } : { label: 'OUTSIDE', tone: 'lose' }
      detail = `${fmtPrice(p.lower)} – ${fmtPrice(p.upper)} · ${inside ? 'INSIDE' : 'OUTSIDE'}`
    } else if (p.mode === 3) {
      const up = p.direction === 0 ? price >= strike : price <= strike
      pill = up ? { label: 'IN PROFIT', tone: 'win' } : { label: 'UNDER', tone: 'lose' }
    } else {
      const winning = p.direction === 0 ? price > strike : price < strike
      pill = winning ? { label: 'WINNING', tone: 'win' } : { label: 'LOSING', tone: 'lose' }
      detail = `STRIKE ${fmtPrice(p.strike)}${price ? ` · NOW ${price.toFixed(2)}` : ''}`
    }
  }
  const maxPayout = (p.stake * p.multiplier) / 10_000n
  const bandPct =
    p.mode === 1 && p.openPrice > 0n ? (Number(p.upper - p.lower) / 2 / Number(p.openPrice)) * 100 : undefined
  return {
    key: p.address,
    position: p.address,
    user: p.user,
    assetIndex: p.assetIndex,
    title: title(p.mode, p.direction, p.assetIndex, { durationSecs: total, bandPct, leverage }),
    detail,
    secondsLeft,
    progress: Math.min(1, (nowSecs - opened) / total),
    pill,
    stakeToPayout: `${formatPlay(p.stake)} → ${p.status === 4 ? '?' : formatPlay(maxPayout)}`,
    // Keeper normally settles within seconds; offer the button if it hasn't after 20s (or there is no keeper).
    canSettle: p.status === 0 && secondsLeft === 0 && (!hasKeeper || nowSecs - expiry > 20),
    accent: p.mode === 1 ? 'magenta' : 'ink',
  }
}

export function toSettledRow(e: BetHistoryEntry): SettledBetRow {
  const stake = BigInt(e.stake ?? '0')
  const payout = BigInt(e.payout ?? '0')
  const net = e.status === 'REFUNDED' ? 0n : payout - stake
  const at = e.settledAt ?? e.expiry
  const time = at ? new Date(at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
  const durationSecs = e.expiry && e.openedAt ? e.expiry - e.openedAt : undefined
  const tail =
    e.status === 'REFUNDED'
      ? 'REFUNDED · ORACLE STALE'
      : e.lucky
        ? `SPIN ${Number(e.lucky.multiplier) / 1e4}X · STRIKE ${fmtPrice(e.lucky.strike)}`
        : e.openPrice
          ? `ENTRY ${fmtPrice(e.openPrice)}`
          : ''
  return {
    key: e.position,
    title: title(e.mode, e.direction, e.assetIndex, { durationSecs }),
    detail: [time, tail].filter(Boolean).join(' · '),
    amount: e.status === 'REFUNDED' ? `±0` : formatPlay(net, { signed: true }),
    tone: e.status === 'REFUNDED' ? 'neutral' : net > 0n ? 'up' : 'down',
    avatar:
      e.mode === 2
        ? { glyph: e.lucky ? `${Number(e.lucky.multiplier) / 1e4}x` : '?', tone: 'lucky' }
        : e.status === 'REFUNDED'
          ? { glyph: '↺', tone: 'neutral' }
          : e.direction === 1
            ? { glyph: '▼', tone: 'down' }
            : { glyph: '▲', tone: 'up' },
    settleSig: e.settleSig,
  }
}

export function historyStats(entries: BetHistoryEntry[], nowSecs: number) {
  const startOfDay = new Date(nowSecs * 1000)
  startOfDay.setHours(0, 0, 0, 0)
  const dayStart = startOfDay.getTime() / 1000
  let todayNet = 0n
  let won = 0
  let lost = 0
  for (const e of entries) {
    if (e.status === 'WON') won++
    if (e.status === 'LOST') lost++
    if ((e.settledAt ?? 0) >= dayStart && e.status !== 'REFUNDED')
      todayNet += BigInt(e.payout ?? '0') - BigInt(e.stake ?? '0')
  }
  let streak = 0
  for (const e of entries) {
    if (e.status === 'REFUNDED') continue
    if (e.status === 'WON') streak++
    else break
  }
  return {
    todayPl: formatPlay(todayNet, { signed: true }),
    todayTone: todayNet > 0n ? ('up' as const) : todayNet < 0n ? ('down' as const) : ('plain' as const),
    winRate: won + lost ? `${Math.round((won / (won + lost)) * 100)}%` : '—',
    streak: String(streak),
  }
}
