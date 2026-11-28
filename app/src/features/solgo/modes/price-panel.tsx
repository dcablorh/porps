/** Night-plate chart panel for the console screens: header row, big price, sparkline that fills the rest. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Text, View } from 'react-native'
import { Sparkline, type SparkLine } from './sparkline'
import { C, F, R } from './tokens'
import { Display } from './ui'

/** Keeps the last `n` prices whenever `value` changes. */
export function usePriceRing(value: number | undefined, stamp: number, n = 90) {
  const ring = useRef<number[]>([])
  const [, bump] = useState(0)
  useEffect(() => {
    if (!value) return
    ring.current = [...ring.current, value].slice(-n)
    bump((x) => x + 1)
  }, [stamp, value, n])
  return ring.current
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
