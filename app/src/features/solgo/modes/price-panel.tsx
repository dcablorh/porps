/** Night-plate chart panel for the console screens: header row, big price, sparkline that fills the rest. */
import { useEffect, useState, type ReactNode } from 'react'
import { Text, View } from 'react-native'
import { Sparkline, type SparkLine } from './sparkline'
import { C, F, R } from './tokens'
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
  return (
    <View style={{ flex: 1, minHeight, backgroundColor: C.nightPlate, borderRadius: R.md, borderWidth: 2, borderColor: C.inkBlack, overflow: 'hidden' }}>
      <View style={{ paddingHorizontal: 12, paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View>
          <Text style={{ fontFamily: F.mono, fontSize: 11, fontWeight: '700', letterSpacing: 0.9, color: C.boneWhite }}>{title}</Text>
          <Display size={38} color={C.hiVisYellow}>
            {price}
          </Display>
        </View>
        {ribbon}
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
  const bg = tone === 'matcha' ? C.matchaCream : tone === 'red' ? C.firecrackerRed : 'rgba(249,245,242,0.12)'
  const fg = tone === 'red' ? C.boneWhite : tone === 'matcha' ? C.inkBlack : C.boneWhite
  return (
    <View style={{ backgroundColor: bg, borderRadius: R.full, borderWidth: 2, borderColor: C.inkBlack, paddingHorizontal: 10, paddingVertical: 4, marginTop: 4 }}>
      <Text style={{ fontFamily: F.mono, fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: fg }}>{text}</Text>
    </View>
  )
}

/** Magenta payout strip: STAKE · x / WIN PAYS. */
export function PayoutStrip({ left, leftBig, right, rightBig }: { left: string; leftBig: string; right: string; rightBig: string }) {
  return (
    <View style={{ marginTop: 10 }}>
      <View style={{ position: 'absolute', top: 4, left: 4, right: -4, bottom: -4, borderRadius: R.md, backgroundColor: C.inkBlack }} />
      <View style={{ backgroundColor: C.magentaPunch, borderRadius: R.md, borderWidth: 2, borderColor: C.inkBlack, padding: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <Text style={{ fontFamily: F.mono, fontSize: 11, fontWeight: '700', letterSpacing: 0.9, color: C.boneWhite }}>{left}</Text>
          <Display size={30} color={C.boneWhite}>
            {leftBig}
          </Display>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontFamily: F.mono, fontSize: 11, fontWeight: '700', letterSpacing: 0.9, color: C.boneWhite }}>{right}</Text>
          <Display size={30} color={C.hiVisYellow}>
            {rightBig}
          </Display>
        </View>
      </View>
    </View>
  )
}
