/**
 * Domed keys (console-spec §5, §8 rows 1–3): PRESS pill, ☰ and ♪ round keys.
 * The side stays put while the cap sinks translateY 0→5 and scale 1→0.96 with a stiff spring,
 * so the visible side shrinks from 6 to 1dp. Faces come from the theme.
 */
import { useRef, type ReactNode, useState } from 'react'
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg'
import { hKeyLight, hKeyMedium, hSoft, hWarn } from '../solgo/modes/haptic'
import { sfx, type SfxCue } from '../solgo/modes/sfx'
import { useConsoleTheme, type Tone } from './console-theme'
import { Grain } from './grain'
import { useReduceMotion } from './motion'
import { useTilt } from './tilt'

const SINK = { damping: 15, stiffness: 900, mass: 0.4 }
const RISE = { damping: 12, stiffness: 700, mass: 0.4 }
const INK = '#1a1a1a'

/** Specular highlight of a domed key. With tilt it slides a few dp the way a real gloss would; static otherwise. */
function KeyGloss({ left, top, w, h, rotate = 0, dx, dy }: { left: number; top: number; w: number; h: number; rotate?: number; dx: number; dy: number }) {
  const tilt = useTilt()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const transform: any[] = []
  if (tilt) {
    transform.push({ translateX: tilt.roll.interpolate({ inputRange: [-1, 1], outputRange: [-dx, dx] }) })
    transform.push({ translateY: tilt.pitch.interpolate({ inputRange: [-1, 1], outputRange: [dy, -dy] }) })
  }
  if (rotate) transform.push({ rotate: `${rotate}deg` })
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', left, top, width: w, height: h, borderRadius: h / 2, backgroundColor: '#fff', opacity: 0.6, transform }} />
}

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

function usePressHandlers(k: KeyBase, haptic: () => void, cue: SfxCue) {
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
        haptic()
        sfx(cue)
        if (k.instant) k.onPress?.()
      },
      onPressOut: () => {
        sink.up()
        if (!k.disabled) {
          hSoft()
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
  const { cap, props: pp } = usePressHandlers({ ...props, disabled: off, onPress: props.onPress }, hKeyMedium, 'key-thock-down')
  const top = off ? t.press.disabledTop : t.press.top
  const side = off ? t.press.disabledSide : t.press.side
  const d = t.domed ? r.depth : 2
  const rr = r.h / 2
  const W = r.w
  // Deterministic fit (adjustsFontSizeToFit is a no-op on web): ~0.6em per glyph in the room left of the pill.
  const room = W - 28 - (pill ? pill.length * 6.2 + 26 : 0) - (busy ? 24 : 0)
  const labelSize = Math.max(12, Math.min(22, Math.floor(room / (label.length * 0.62))))
  const gid = off ? 'pk0' : 'pk1'
  return (
    <Pressable {...pp} style={{ position: 'absolute', left: r.x, top: r.y, width: W, height: r.h + r.depth }}>
      <Svg width={W} height={r.h + r.depth} style={StyleSheet.absoluteFill}>
        <Rect x={1.25} y={d + 1.25} width={W - 2.5} height={r.h - 2.5} rx={rr} fill={side} stroke={INK} strokeWidth={2.5} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: r.h }, cap]}>
        <Svg width={W} height={r.h} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#fff" stopOpacity={0.55} />
              <Stop offset="0.45" stopColor="#fff" stopOpacity={0} />
              <Stop offset="1" stopColor={INK} stopOpacity={0.15} />
            </LinearGradient>
          </Defs>
          <Rect x={1.25} y={1.25} width={W - 2.5} height={r.h - 2.5} rx={rr} fill={top} stroke={INK} strokeWidth={2.5} />
          {t.domed && !props.lowData ? (
            <>
              <Rect x={1.25} y={1.25} width={W - 2.5} height={r.h - 2.5} rx={rr} fill={`url(#${gid})`} />
            </>
          ) : null}
        </Svg>
        {t.domed && !props.lowData && !off ? <Grain kind="plastic" width={W} height={r.h} radius={rr} /> : null}
        {t.domed && !props.lowData ? <KeyGloss left={rr * 0.6} top={7} w={W * 0.42} h={6} dx={W * 0.06} dy={1.5} /> : null}
        <View style={s.pillRow}>
          {busy ? <ActivityIndicator color={t.press.disabledLabel} /> : null}
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[s.label, { fontSize: labelSize, color: off ? t.press.disabledLabel : t.press.glyph }]}>
            {label}
          </Text>
          {pill ? (
            <View style={[s.pill, { backgroundColor: t.press.pillBg }]}>
              <Text numberOfLines={1} style={[s.pillText, { color: t.press.pillText }]}>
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
  const { cap, props: pp } = usePressHandlers(props, hKeyLight, 'key-tick-down')
  const c = k.r + 4
  const d = t.domed ? k.depth : 2
  const gid = `dk${props.tone}`
  return (
    <Pressable {...pp} style={{ position: 'absolute', left: k.cx - c, top: k.cy - c, width: 2 * c, height: 2 * c + k.depth, opacity: props.dim ? 0.6 : 1 }}>
      <Svg width={2 * c} height={2 * c + k.depth} style={StyleSheet.absoluteFill}>
        <Circle cx={c} cy={c + d} r={k.r} fill={tone.side} stroke={INK} strokeWidth={2.5} />
        <Rect x={c - k.r} y={c} width={2 * k.r} height={d} fill={tone.side} />
        <Line x1={c - k.r} y1={c} x2={c - k.r} y2={c + d} stroke={INK} strokeWidth={2.5} />
        <Line x1={c + k.r} y1={c} x2={c + k.r} y2={c + d} stroke={INK} strokeWidth={2.5} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 2 * c, height: 2 * c, alignItems: 'center', justifyContent: 'center' }, cap]}>
        <Svg width={2 * c} height={2 * c} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={gid} cx="0.35" cy="0.3" r="0.85">
              <Stop offset="0" stopColor="#fff" stopOpacity={0.6} />
              <Stop offset="0.4" stopColor="#fff" stopOpacity={0} />
              <Stop offset="1" stopColor={INK} stopOpacity={0.2} />
            </RadialGradient>
          </Defs>
          <Circle cx={c} cy={c} r={k.r} fill={tone.top} stroke={INK} strokeWidth={2.5} />
          {t.domed && !props.lowData ? (
            <>
              <Circle cx={c} cy={c} r={k.r} fill={`url(#${gid})`} />
            </>
          ) : null}
        </Svg>
        {t.domed && !props.lowData ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: c - k.r, top: c - k.r, width: 2 * k.r, height: 2 * k.r }}>
            <Grain kind="rubber" width={2 * k.r} height={2 * k.r} radius={k.r} />
          </View>
        ) : null}
        {t.domed && !props.lowData ? <KeyGloss left={c - k.r * 0.64} top={c - k.r * 0.6} w={k.r * 0.64} h={k.r * 0.36} rotate={-30} dx={k.r * 0.16} dy={k.r * 0.1} /> : null}
        <Text style={[s.glyph, { color: tone.glyph }]}>{glyph}</Text>
        {props.children}
      </Animated.View>
    </Pressable>
  )
}

const s = StyleSheet.create({
  pillRow: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14 },
  label: { fontWeight: '900', fontSize: 22, textTransform: 'uppercase', letterSpacing: -0.3, flexShrink: 1 },
  pill: { borderRadius: 100, paddingHorizontal: 8, paddingVertical: 4, flexShrink: 0, maxWidth: 110 },
  pillText: { fontFamily: 'monospace', fontWeight: '700', fontSize: 10, letterSpacing: 0.5 },
  glyph: { fontFamily: 'monospace', fontWeight: '700', fontSize: 16 },
})
