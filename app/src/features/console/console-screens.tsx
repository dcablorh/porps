/**
 * Full-screen states drawn on the handheld's screen: the HOME game list and the win / loss screen
 * ("YOU CALLED IT  +45 PLAY" over a glowing synthwave floor), plus the grid itself.
 */
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { glow, POP, POP_FONT } from '../theme/pop-theme'
import { CART_COLOR, CONSOLE_MODES } from './console-modes'
import { onResultFx, playResultFx } from './console-fx'

/** Perspective floor grid, fading toward the horizon. */
export function SynthGrid({ height = 150, color = POP.lime, opacity = 0.35, fade = POP.ground }: { height?: number; color?: string; opacity?: number; fade?: string }) {
  const W = 400
  const verticals = Array.from({ length: 17 }, (_, i) => {
    const t = (i - 8) / 8
    return `M${W / 2 + t * 60} 0 L${W / 2 + t * 420} ${height}`
  }).join(' ')
  const horizontals = [0.02, 0.09, 0.18, 0.3, 0.45, 0.64, 0.88]
  return (
    <View pointerEvents="none" style={{ height, width: '100%' }}>
      <Svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="sgFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={fade} stopOpacity={1} />
            <Stop offset="0.7" stopColor={fade} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={verticals} stroke={color} strokeWidth={1} strokeOpacity={opacity} />
        {horizontals.map((f) => (
          <Line key={f} x1={0} x2={W} y1={f * height} y2={f * height} stroke={color} strokeWidth={1} strokeOpacity={opacity} />
        ))}
        <Rect x={0} y={0} width={W} height={height} fill="url(#sgFade)" />
      </Svg>
    </View>
  )
}

const LINES: Record<string, string> = {
  updown: 'Above or below. Up to 1.90×.',
  range: 'Stay inside the band.',
  lucky: 'Spin for a strike and a multiplier.',
  moonshot: 'Long or short, capped payouts.',
  arcade: 'Skill games. Free, just for fun.',
}

export function GameList({ current, pick, onPick, onPlay }: { current: number; pick: number; onPick: (i: number) => void; onPlay: (i: number) => void }) {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: POP.ground }]} accessibilityViewIsModal>
      <View style={st.head}>
        <View style={st.headDot} />
        <Text style={st.headText}>SELECT GAME</Text>
      </View>
      {CONSOLE_MODES.map((m, i) => {
        const on = i === pick
        const fun = m.value === 'arcade'
        return (
          <Pressable
            key={m.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${m.title}. ${LINES[m.value]}`}
            onPress={() => (on ? onPlay(i) : onPick(i))}
            style={[
              st.row,
              { borderLeftColor: CART_COLOR[m.value] },
              on && { backgroundColor: '#fff8e1' },
            ]}
          >
            <Text style={[st.num, { color: CART_COLOR[m.value] }]}>{`0${i + 1}`}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[st.title, on && glow(POP.sunburst, 8)]}>{m.title}</Text>
              <Text style={st.sub} numberOfLines={1}>
                {LINES[m.value]}
              </Text>
            </View>
            {fun ? <Text style={st.fun}>FUN</Text> : null}
            {i === current ? <Text style={st.now}>NOW</Text> : null}
            <Text style={[st.arrow, { opacity: on ? 1 : 0 }]}>▶</Text>
          </Pressable>
        )
      })}
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <SynthGrid height={110} opacity={0.25} />
      </View>
    </View>
  )
}

export interface Result {
  won: boolean
  net?: string
  streak: number
}

/** Listens for settled rounds, keeps the win streak and the entrance animation. */
export function useResult(animate: boolean) {
  const [shown, setShown] = useState<Result | null>(null)
  const [anim] = useState(() => new Animated.Value(1))
  const streak = useRef(0)
  const motion = useRef(animate)
  useEffect(() => {
    motion.current = animate
  }, [animate])
  useEffect(
    () =>
      onResultFx((won, net) => {
        streak.current = won ? streak.current + 1 : 0
        setShown({ won, net, streak: streak.current })
        if (!motion.current) return anim.setValue(1)
        anim.setValue(0)
        Animated.spring(anim, { toValue: 1, damping: 11, stiffness: 220, mass: 0.7, useNativeDriver: true }).start()
      }),
    [anim],
  )
  // Preview builds only (EXPO_PUBLIC_CONSOLE_PREVIEW=1): lets the screenshot script show the win screen on web.
  useEffect(() => {
    if (Platform.OS !== 'web' || process.env.EXPO_PUBLIC_CONSOLE_PREVIEW !== '1') return
    const w = globalThis as unknown as { __porpsResult?: (won: boolean, net: string) => void }
    w.__porpsResult = (won, net) => playResultFx(won, net)
    return () => {
      delete w.__porpsResult
    }
  }, [])
  useEffect(() => {
    if (!shown) return
    const t = setTimeout(() => setShown(null), 9000)
    return () => clearTimeout(t)
  }, [shown])
  return { shown, anim, dismiss: () => setShown(null) }
}

export function ResultScreen({ result, anim, onDismiss }: { result: Result; anim: Animated.Value; onDismiss: () => void }) {
  const color = result.won ? POP.lime : POP.ember
  const [pulse] = useState(() => new Animated.Value(0))
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [pulse])
  const path = result.won ? 'M0 120 L40 104 L60 112 L96 70 L120 88 L170 60 L196 76 L240 40 L270 52 L330 10' : 'M0 30 L40 46 L66 34 L100 70 L130 58 L180 92 L214 80 L250 112 L282 100 L330 130'
  return (
    <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel={`${result.won ? 'You called it' : 'Not this tick'}${result.net ? `, ${result.net}` : ''}. Continue`} style={[StyleSheet.absoluteFill, { backgroundColor: POP.ground }]}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 46, height: 150, opacity: 0.8 }}>
        <Svg width="100%" height="100%" viewBox="0 0 340 140" preserveAspectRatio="none">
          <Path d={path} stroke={color} strokeWidth={2} fill="none" />
          <Line x1={0} x2={340} y1={104} y2={104} stroke={POP.sunburst} strokeWidth={1.2} strokeDasharray="5 5" />
        </Svg>
      </View>
      <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 108, alignItems: 'center', opacity: anim, transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
        <Text style={[st.kicker, { color }, glow(color, 8)]}>{result.won ? 'YOU CALLED IT' : 'NOT THIS TICK'}</Text>
        {result.net ? (
          <Text numberOfLines={1} adjustsFontSizeToFit style={[st.amount, { color }, glow(color, 20)]}>
            {result.net}
          </Text>
        ) : null}
        {result.streak > 0 ? (
          <View style={st.streak}>
            <Text style={[st.streakText, glow(POP.sunburst, 6)]}>{`STREAK ${result.streak}`}</Text>
          </View>
        ) : null}
        <Animated.Text style={[st.cont, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }]}>ANY KEY TO CONTINUE</Animated.Text>
      </Animated.View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <SynthGrid height={160} color={color} opacity={0.3} />
      </View>
    </Pressable>
  )
}

const st = StyleSheet.create({
  head: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  headDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#ff5e24' },
  headText: { fontFamily: POP_FONT.label, fontSize: 11, letterSpacing: 1.6, color: '#5c6066' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, borderLeftWidth: 3, borderLeftColor: 'transparent', borderBottomWidth: 1, borderBottomColor: '#e6e6e6' },
  num: { fontFamily: POP_FONT.label, fontSize: 13 },
  title: { fontFamily: POP_FONT.display, fontSize: 22, letterSpacing: 0.4, color: '#000000' },
  sub: { fontFamily: POP_FONT.body, fontSize: 12, color: '#5c6066' },
  fun: { fontFamily: POP_FONT.label, fontSize: 9, letterSpacing: 1, color: '#232629', backgroundColor: '#e3f1fe', borderRadius: 9999, paddingHorizontal: 7, paddingVertical: 1 },
  now: { fontFamily: POP_FONT.label, fontSize: 9, letterSpacing: 1, color: '#000000', backgroundColor: '#e6e51e', borderRadius: 9999, paddingHorizontal: 7, paddingVertical: 1 },
  arrow: { fontSize: 12, color: '#7700ff' },
  kicker: { fontFamily: POP_FONT.heavy, fontSize: 15, letterSpacing: 3 },
  amount: { fontFamily: POP_FONT.display, fontSize: 46, marginTop: 2, paddingHorizontal: 16 },
  streak: { marginTop: 8, borderWidth: 1.5, borderColor: '#e6e51e', backgroundColor: '#e6e51e', borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 3 },
  streakText: { fontFamily: POP_FONT.label, fontSize: 13, letterSpacing: 2, color: '#000000' },
  cont: { marginTop: 16, fontFamily: POP_FONT.label, fontSize: 11, letterSpacing: 2, color: '#5c6066' },
})
