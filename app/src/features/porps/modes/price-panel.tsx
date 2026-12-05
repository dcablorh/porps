/** Night-plate chart panel for the console screens: header row, big price, sparkline that fills the rest. */
import { useEffect, useState, type ReactNode } from 'react'
import { Animated, Text, View } from 'react-native'
import { Sparkline, type SparkLine } from './sparkline'
import { SynthGrid } from '../../console/console-screens'
import { glow } from '../../theme/pop-theme'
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

export function PricePanel({ title, price, points, lines, ribbon, minHeight = 200 }: { title: string; price: string; points: number[]; lines?: SparkLine[]; ribbon?: ReactNode; minHeight?: number }) {
  const [box, setBox] = useState({ w: 0, h: 0 })
  // LCD tick: the number swaps instantly, then the digits blink dim → full (≈120ms) so a new price reads as an update.
  const [blink] = useState(() => new Animated.Value(1))
  const [seen, setSeen] = useState(price)
  if (seen !== price) setSeen(price)
  useEffect(() => {
    if (seen === '···') return
    blink.setValue(0.35)
    Animated.timing(blink, { toValue: 1, duration: 120, useNativeDriver: true }).start()
  }, [seen, blink])
  return (
    <View style={{ flex: 1, minHeight, backgroundColor: L.panel, borderRadius: R.md, borderWidth: 2, borderColor: L.line, overflow: 'hidden' }}>
      <View style={{ paddingHorizontal: 12, paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View>
          <Text style={{ fontFamily: F.mono, fontSize: 11, letterSpacing: 0.9, color: L.dim }}>{title}</Text>
          <Animated.View style={{ opacity: blink }}>
            <Display size={38} color={L.text} style={glow('rgba(61,255,154,0.55)', 12)}>
              {price}
            </Display>
          </Animated.View>
        </View>
        {ribbon}
      </View>
      {/* the synthwave floor sits behind the line */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <SynthGrid height={Math.round(Math.max(60, box.h * 0.6))} opacity={0.22} fade={L.panel} />
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {box.w > 0 && box.h > 20 ? (
          <View style={{ margin: -2 }}>
            <Sparkline points={points} lines={lines} width={box.w + 4} height={box.h + 4} />
          </View>
        ) : null}
      </View>
    </View>
  )
}

export function Ribbon({ text, tone }: { text: string; tone: 'matcha' | 'red' | 'ink' }) {
  const bg = tone === 'matcha' ? L.green : tone === 'red' ? L.red : L.panel2
  const fg = tone === 'ink' ? L.text : L.ink
  return (
    <View style={{ backgroundColor: bg, borderRadius: R.full, borderWidth: 2, borderColor: L.line, paddingHorizontal: 10, paddingVertical: 3, marginTop: 4 }}>
      <Text style={{ fontFamily: F.mono, fontSize: 11, letterSpacing: 0.8, color: fg }}>{text}</Text>
    </View>
  )
}

/** Payout strip: the screen's hero slab (brand fill, 2px outline) with the win amount on a sunburst sticker. */
export function PayoutStrip({ left, leftBig, right, rightBig }: { left: string; leftBig: string; right: string; rightBig: string }) {
  return (
    <View style={{ marginTop: 10 }}>
      <View style={{ backgroundColor: L.panel, borderRadius: R.md, borderWidth: 1.5, borderColor: 'rgba(61,255,154,0.45)', padding: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <Text style={{ fontFamily: F.mono, fontSize: 11, letterSpacing: 1, color: L.dim }}>{left}</Text>
          <Display size={28} color={L.text}>
            {leftBig}
          </Display>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontFamily: F.mono, fontSize: 11, letterSpacing: 1, color: L.dim }}>{right}</Text>
          <Display size={28} color={L.green} style={glow('rgba(61,255,154,0.7)', 14)}>
            {rightBig}
          </Display>
        </View>
      </View>
    </View>
  )
}
