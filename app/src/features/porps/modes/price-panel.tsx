/**
 * Price panel for the console screens: header row, pixel price, sparkline that fills the rest.
 *
 * Arcade-sketchpad treatment — Paper White card, no outline, no neon floor: the Signal Blue line is the only
 * decoration, and the live state is a single orange pill.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Animated, Text, View } from 'react-native'
import { CARD_SHADOW } from '../../theme/pop-theme'
import { Sparkline, type SparkLine } from './sparkline'
import { F, L, R } from './tokens'
import { Display } from './ui'

/**
 * Rolling SOL/USD samples, kept at module level so the line survives mode switches (the console unmounts a
 * mode's screen on every knob turn; a per-screen ring restarted empty each time, which read as a blank chart).
 * The devnet push feed only republishes about every 30s, so repeated polls usually return the same value:
 * every poll still adds a sample (the line stays flat and alive instead of empty).
 */
const RING: number[] = []
const RING_LISTENERS = new Set<() => void>()
let ringStamp = 0

export function usePriceRing(value: number | undefined, stamp: number, n = 90) {
  const [, bump] = useState(0)
  useEffect(() => {
    const l = () => bump((x) => x + 1)
    RING_LISTENERS.add(l)
    return () => {
      RING_LISTENERS.delete(l)
    }
  }, [])
  useEffect(() => {
    if (!value || stamp === ringStamp) return
    ringStamp = stamp
    RING.push(value)
    if (RING.length > n) RING.splice(0, RING.length - n)
    RING_LISTENERS.forEach((l) => l())
  }, [stamp, value, n])
  // One sample is enough to draw: duplicate it so the sparkline shows a flat line at the live price at once.
  return RING.length === 1 ? [RING[0], RING[0]] : RING.slice()
}

export function PricePanel({
  title,
  price,
  points,
  lines,
  ribbon,
  minHeight = 200,
}: {
  title: string
  price: string
  points: number[]
  lines?: SparkLine[]
  ribbon?: ReactNode
  minHeight?: number
}) {
  const [box, setBox] = useState({ w: 0, h: 0 })
  // The number swaps instantly, then the digits blink dim → full (≈120ms) so a new price reads as an update.
  const [blink] = useState(() => new Animated.Value(1))
  const [seen, setSeen] = useState(price)
  if (seen !== price) setSeen(price)
  useEffect(() => {
    if (seen === '···') return
    blink.setValue(0.35)
    Animated.timing(blink, { toValue: 1, duration: 120, useNativeDriver: true }).start()
  }, [seen, blink])
  return (
    <View
      style={{
        flex: 1,
        minHeight,
        backgroundColor: L.panel,
        borderRadius: R.card,
        overflow: 'hidden',
        ...CARD_SHADOW,
      }}
    >
      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: 14,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
        }}
      >
        <View>
          <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 1.1, color: L.dim, textTransform: 'uppercase' }}>
            {title}
          </Text>
          <Animated.View style={{ opacity: blink, marginTop: 2 }}>
            <Display size={40} color={L.text}>
              {price}
            </Display>
          </Animated.View>
        </View>
        {ribbon}
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {box.w > 0 && box.h > 20 ? (
          <Sparkline points={points} lines={lines} width={box.w} height={box.h} />
        ) : null}
      </View>
    </View>
  )
}

/** Small state ribbon. matcha (= up/gain) is Highlighter Yellow; red is Annotation; ink is the recessed grey. */
export function Ribbon({ text, tone }: { text: string; tone: 'matcha' | 'red' | 'ink' }) {
  const bg = tone === 'matcha' ? L.yellow : tone === 'red' ? L.red : L.panel2
  const fg = tone === 'ink' ? L.dim : L.ink
  return (
    <View
      style={{
        backgroundColor: bg,
        borderRadius: R.full,
        paddingHorizontal: 10,
        paddingVertical: 4,
        marginTop: 4,
      }}
    >
      <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 0.7, color: fg, textTransform: 'uppercase' }}>
        {text}
      </Text>
    </View>
  )
}

/** Payout strip: stake on the left, the win amount on a Highlighter chip — the only yellow block on the screen. */
export function PayoutStrip({
  left,
  leftBig,
  right,
  rightBig,
}: {
  left: string
  leftBig: string
  right: string
  rightBig: string
}) {
  return (
    <View style={{ marginTop: 10 }}>
      <View
        style={{
          backgroundColor: L.panel,
          borderRadius: R.card,
          padding: 14,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          ...CARD_SHADOW,
        }}
      >
        <View>
          <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 1, color: L.dim, textTransform: 'uppercase' }}>
            {left}
          </Text>
          <Display size={28} color={L.text}>
            {leftBig}
          </Display>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 1, color: L.dim, textTransform: 'uppercase' }}>
            {right}
          </Text>
          <View style={{ backgroundColor: L.yellow, borderRadius: R.full, paddingHorizontal: 10, marginTop: 3 }}>
            <Display size={26} color={L.ink}>
              {rightBig}
            </Display>
          </View>
        </View>
      </View>
    </View>
  )
}
