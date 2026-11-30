/**
 * Keycaps (console-spec §5, §8 rows 1–3): PRESS, ☰ and ♪ as chunky mechanical-style keys. Rounded-square
 * caps with no outline: a darker skirt for depth, a dished top face and a soft contact shadow.
 * The side stays put while the cap sinks translateY 0→5 and scale 1→0.96 with a stiff spring,
 * so the visible side shrinks from 6 to 1dp. Each key has a paired down/up haptic. Faces come from the theme.
 */
import { type ReactNode, useState } from 'react'
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { hPressDown, hPressUp, hRoundDown, hRoundUp, hWarn } from '../solgo/modes/haptic'
import { sfx, type SfxCue } from '../solgo/modes/sfx'
import { useConsoleTheme, type Tone } from './console-theme'
import { useReduceMotion } from './motion'

const SINK = { damping: 15, stiffness: 900, mass: 0.4 }
const RISE = { damping: 12, stiffness: 700, mass: 0.4 }
/** Contact-shadow tint under the caps: a cool violet reads softer than black on the white body. */
const SHADOW = '#2b2350'
/** Keycap corner radius and the inset of the dished top face. */
const KEY_R = 11
const DISH = 4

function useKeySink(instant: boolean) {
  const [p] = useState(() => new Animated.Value(0))
  const to = (v: number) => {
    if (instant) p.setValue(v)
    else Animated.spring(p, { toValue: v, ...(v ? SINK : RISE), useNativeDriver: true }).start()
  }
  const cap = { transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [0, 5] }) }, { scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) }] }
  return { cap, down: () => to(1), up: () => to(0) }
}

interface KeyBase {
  disabled?: boolean
  lowData?: boolean
  a11y: string
  testID?: string
  onPress?: () => void
  onLongPress?: () => void
  /** Fire on press-in (timing games). */
  instant?: boolean
}

function usePressHandlers(k: KeyBase, down: () => void, cue: SfxCue, up: () => void) {
  const reduce = useReduceMotion()
  const sink = useKeySink(!!k.lowData || reduce)
  return {
    cap: sink.cap,
    props: {
      hitSlop: 6,
      accessibilityRole: 'button' as const,
      accessibilityLabel: k.a11y,
      accessibilityState: { disabled: !!k.disabled },
      testID: k.testID,
      delayLongPress: 500,
      onPressIn: () => {
        sink.down()
        if (k.disabled) {
          sfx('key-locked-thud')
          return hWarn()
        }
        down()
        sfx(cue)
        if (k.instant) k.onPress?.()
      },
      onPressOut: () => {
        sink.up()
        if (!k.disabled) {
          up()
          sfx('key-thock-up')
        }
      },
      onPress: k.disabled || k.instant ? undefined : k.onPress,
      onLongPress: k.disabled ? undefined : k.onLongPress,
    },
  }
}

export interface PressKeyProps extends KeyBase {
  rect: { x: number; y: number; w: number; h: number; depth: number }
  label: string
  pill?: string
  busy?: boolean
}

export function PressKey(props: PressKeyProps) {
  const { rect: r, label, pill, busy } = props
  const t = useConsoleTheme()
  const off = !!props.disabled || !!busy
  const { cap, props: pp } = usePressHandlers({ ...props, disabled: off, onPress: props.onPress }, hPressDown, 'key-thock-down', hPressUp)
  const top = off ? t.press.disabledTop : t.press.top
  const side = off ? t.press.disabledSide : t.press.side
  const rich = t.domed && !props.lowData
  const d = t.domed ? r.depth : 2
  const rr = KEY_R
  const W = r.w
  // Deterministic fit (adjustsFontSizeToFit is a no-op on web): ~0.64em per glyph in the room left of the pill.
  const room = W - 28 - (pill ? pill.length * 6.2 + 26 : 0) - (busy ? 24 : 0)
  const labelSize = Math.max(12, Math.min(21, Math.floor(room / (label.length * 0.64))))
  const gid = off ? 'pk0' : 'pk1'
  return (
    <Pressable {...pp} style={{ position: 'absolute', left: r.x, top: r.y, width: W, height: r.h + r.depth }}>
      <Svg width={W} height={r.h + r.depth + 4} style={StyleSheet.absoluteFill}>
        {rich ? <Rect x={2} y={d + 3} width={W - 4} height={r.h - 2} rx={rr} fill={SHADOW} opacity={0.2} /> : null}
        <Rect x={0} y={d} width={W} height={r.h} rx={rr} fill={side} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: r.h }, cap]}>
        <Svg width={W} height={r.h} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000" stopOpacity={0.06} />
              <Stop offset="0.6" stopColor="#fff" stopOpacity={0.06} />
              <Stop offset="1" stopColor="#fff" stopOpacity={0.14} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={W} height={r.h} rx={rr} fill={top} />
          {/* keycap dish: the slightly concave top face inside the skirt */}
          {rich ? <Rect x={DISH} y={DISH - 1} width={W - 2 * DISH} height={r.h - 2 * DISH - 1} rx={rr - DISH} fill={`url(#${gid})`} /> : null}
        </Svg>
        <View style={s.pillRow}>
          {busy ? <ActivityIndicator color={t.press.disabledLabel} /> : null}
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[s.label, { fontSize: labelSize, color: off ? t.press.disabledLabel : t.press.glyph }]}>
            {label}
          </Text>
          {pill ? (
            <View style={[s.pill, { backgroundColor: off ? 'rgba(0,0,0,0.06)' : t.press.pillBg }]}>
              <Text numberOfLines={1} style={[s.pillText, { color: off ? t.press.disabledLabel : t.press.pillText }]}>
                {pill}
              </Text>
            </View>
          ) : null}
        </View>
      </Animated.View>
    </Pressable>
  )
}

export interface RoundKeyProps extends KeyBase {
  k: { cx: number; cy: number; r: number; depth: number }
  tone: 'menu' | 'sound'
  glyph: string
  dim?: boolean
  children?: ReactNode
}

export function RoundKey(props: RoundKeyProps) {
  const { k, glyph } = props
  const t = useConsoleTheme()
  const tone: Tone = props.tone === 'menu' ? t.menuKey : t.soundKey
  const { cap, props: pp } = usePressHandlers(props, hRoundDown, 'key-tick-down', hRoundUp)
  const rich = t.domed && !props.lowData
  const c = k.r + 4
  const d = t.domed ? k.depth : 2
  const gid = `dk${props.tone}`
  return (
    <Pressable {...pp} style={{ position: 'absolute', left: k.cx - c, top: k.cy - c, width: 2 * c, height: 2 * c + k.depth, opacity: props.dim ? 0.55 : 1 }}>
      <Svg width={2 * c} height={2 * c + k.depth + 4} style={StyleSheet.absoluteFill}>
        {rich ? <Rect x={c - k.r + 1} y={c - k.r + d + 3} width={2 * k.r} height={2 * k.r} rx={KEY_R} fill={SHADOW} opacity={0.22} /> : null}
        <Rect x={c - k.r} y={c - k.r + d} width={2 * k.r} height={2 * k.r} rx={KEY_R} fill={tone.side} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 2 * c, height: 2 * c, alignItems: 'center', justifyContent: 'center' }, cap]}>
        <Svg width={2 * c} height={2 * c} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000" stopOpacity={0.08} />
              <Stop offset="0.6" stopColor="#fff" stopOpacity={0.05} />
              <Stop offset="1" stopColor="#fff" stopOpacity={0.12} />
            </LinearGradient>
          </Defs>
          <Rect x={c - k.r} y={c - k.r} width={2 * k.r} height={2 * k.r} rx={KEY_R} fill={tone.top} />
          {rich ? <Rect x={c - k.r + DISH} y={c - k.r + DISH - 1} width={2 * (k.r - DISH)} height={2 * (k.r - DISH) - 1} rx={KEY_R - DISH} fill={`url(#${gid})`} /> : null}
        </Svg>
        <Text style={[s.glyph, { color: tone.glyph }]}>{glyph}</Text>
        {props.children}
      </Animated.View>
    </Pressable>
  )
}

const s = StyleSheet.create({
  pillRow: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14 },
  label: { fontWeight: '900', fontSize: 21, textTransform: 'uppercase', letterSpacing: 0.4, flexShrink: 1 },
  pill: { borderRadius: 100, paddingHorizontal: 9, paddingVertical: 4, flexShrink: 0, maxWidth: 110 },
  pillText: { fontFamily: 'monospace', fontWeight: '700', fontSize: 10, letterSpacing: 0.5 },
  glyph: { fontFamily: 'monospace', fontWeight: '700', fontSize: 16 },
})
