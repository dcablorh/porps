/**
 * Motion pieces from the finals spec: DigitRoll (§26), LiveProjection (§22), InkingBeat (§23).
 * RN Animated only (no Reanimated dependency). Presentational.
 */
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Text, View, type TextStyle } from 'react-native'
import { tabular } from './solgo-ui-primitives'

const ROLL_EASE = Easing.bezier(0.2, 0.8, 0.2, 1)

function Glyph({ ch, className, style, up }: { ch: string; className: string; style?: TextStyle; up: boolean }) {
  const [t] = useState(() => new Animated.Value(1))
  const prev = useRef(ch)
  useEffect(() => {
    if (prev.current !== ch) {
      prev.current = ch
      t.setValue(0)
      Animated.timing(t, { toValue: 1, duration: 220, easing: ROLL_EASE, useNativeDriver: true }).start()
    }
  }, [ch, t])
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [up ? -18 : 18, 0] })
  return (
    <Animated.Text className={className} style={[tabular, style, { opacity: t, transform: [{ translateY }] }]}>
      {ch}
    </Animated.Text>
  )
}

/** Only changed glyphs roll (220ms). Rolls down for a rise, up for a fall. */
export function DigitRoll({ value, className, style }: { value: string; className: string; style?: TextStyle }) {
  const last = useRef(value)
  // eslint-disable-next-line react-hooks/refs -- compares against the previous value, which is updated after commit
  const up = parseFloat(value.replace(/[^0-9.-]/g, '')) >= parseFloat(last.current.replace(/[^0-9.-]/g, ''))
  useEffect(() => {
    last.current = value
  }, [value])
  return (
    <View className="flex-row" accessibilityLabel={value}>
      {value.split('').map((ch, i) => (
        <Glyph key={`${i}-${value.length}`} ch={ch} className={className} style={style} up={up} />
      ))}
    </View>
  )
}

/** §22 "Right now you'd take": flips matcha/red with the live state. */
export function LiveProjection({
  winning,
  amount,
  cushion,
  secondsLeft,
}: {
  winning: boolean
  amount: string
  cushion: string
  secondsLeft: number
}) {
  return (
    <View
      accessibilityLiveRegion="polite"
      className={`w-full rounded-md border-2 border-ink-black p-[14px] ${winning ? 'bg-matcha-cream' : 'bg-firecracker-red'}`}
    >
      <View className="flex-row justify-between">
        <Text
          className={`font-mono text-[11px] font-bold tracking-[0.06em] ${winning ? 'text-ink-black' : 'text-bone-white'}`}
        >
          RIGHT NOW YOU&apos;D TAKE
        </Text>
        <Text
          className={`font-mono text-[11px] font-bold ${winning ? 'text-ink-black' : 'text-bone-white'}`}
          style={tabular}
        >
          {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
        </Text>
      </View>
      <DigitRoll
        value={amount}
        className={`font-display text-[56px] font-black leading-none ${winning ? 'text-ink-black' : 'text-bone-white'}`}
      />
      <Text className={`font-mono text-[12px] font-bold ${winning ? 'text-ink-black' : 'text-bone-white'}`}>
        {cushion}
      </Text>
    </View>
  )
}

/** §23 settle suspense: roller + three plates. Never says "settling on chain". */
export function InkingBeat({
  plates,
  slow,
}: {
  plates: { label: string; done: boolean; color: 'yellow' | 'magenta' | 'ink' }[]
  slow: boolean
}) {
  const [x] = useState(() => new Animated.Value(-30))
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(x, { toValue: 30, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(x, { toValue: -30, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    )
    a.start()
    return () => a.stop()
  }, [x])
  const fill = { yellow: 'bg-hi-vis-yellow', magenta: 'bg-magenta-punch', ink: 'bg-ink-black' }
  return (
    <View
      className="w-full rounded-md border-2 border-ink-black bg-bone-white p-[14px]"
      accessibilityLiveRegion="polite"
    >
      <Text className="font-mono text-[11px] font-bold tracking-[0.06em] text-ink-black">0:00 · PRICE LOCKED</Text>
      <View className="my-3 items-center">
        <Animated.View
          className="h-10 w-48 rounded-full border-2 border-ink-black bg-hi-vis-yellow"
          style={{ transform: [{ translateX: x }] }}
        />
      </View>
      <Text className="font-display text-[26px] font-black uppercase text-ink-black">Inking the result…</Text>
      {plates.map((p) => (
        <View key={p.label} className="mt-2">
          <Text className="font-mono text-[11px] text-ink-black">{p.label}</Text>
          <View className="mt-1 h-3 overflow-hidden rounded-full border-2 border-ink-black bg-paper-shade">
            <View className={`h-full ${p.done ? `w-full ${fill[p.color]}` : 'w-0'}`} />
          </View>
        </View>
      ))}
      {slow ? (
        <Text className="mt-2 font-mono text-[11px] text-ink-black/70">Still inking · your call is safe</Text>
      ) : null}
    </View>
  )
}
