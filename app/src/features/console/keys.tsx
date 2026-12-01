/**
 * Pop Trade sticker keys (console-spec §5, §8 rows 1–3): PRESS is the one primary pill (brand fill), ☰ and ♪ are
 * rainbow sticker circles. Every key has a 2px outline and a hard near-black press edge underneath; no gradients.
 * The side stays put while the cap sinks translateY 0→5 and scale 1→0.96 with a stiff spring,
 * so the visible side shrinks from 6 to 1dp. Each key has a paired down/up haptic. Faces come from the theme.
 */
import { type ReactNode, useState } from 'react'
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, Rect } from 'react-native-svg'
import { hPressDown, hPressUp, hRoundDown, hRoundUp, hWarn } from '../solgo/modes/haptic'
import { sfx, type SfxCue } from '../solgo/modes/sfx'
import { useConsoleTheme, type Tone } from './console-theme'
import { POP_FONT } from '../theme/pop-theme'
import { useReduceMotion } from './motion'

const SINK = { damping: 15, stiffness: 900, mass: 0.4 }
const RISE = { damping: 12, stiffness: 700, mass: 0.4 }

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
  const d = t.domed ? r.depth : 2
  const rr = r.h / 2
  const W = r.w
  // Deterministic fit (adjustsFontSizeToFit is a no-op on web): ~0.68em per glyph in the room left of the pill.
  const room = W - 32 - (pill ? pill.length * 6.6 + 28 : 0) - (busy ? 24 : 0)
  const labelSize = Math.max(12, Math.min(19, Math.floor(room / (label.length * 0.68))))
  return (
    <Pressable {...pp} style={{ position: 'absolute', left: r.x, top: r.y, width: W, height: r.h + r.depth }}>
      {/* the hard press edge: a near-black pill one key-depth below; the cap sinks onto it */}
      <Svg width={W} height={r.h + r.depth} style={StyleSheet.absoluteFill}>
        <Rect x={1} y={d + 1} width={W - 2} height={r.h - 2} rx={rr - 1} fill={t.press.side} stroke={t.outline} strokeWidth={2} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: r.h }, cap]}>
        <Svg width={W} height={r.h} style={StyleSheet.absoluteFill}>
          <Rect x={1} y={1} width={W - 2} height={r.h - 2} rx={rr - 1} fill={top} stroke={t.outline} strokeWidth={2} />
        </Svg>
        <View style={s.pillRow}>
          {busy ? <ActivityIndicator color={t.press.disabledLabel} /> : null}
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[s.label, { fontSize: labelSize, color: off ? t.press.disabledLabel : t.press.glyph }]}>
            {label}
          </Text>
          {pill ? (
            <View style={[s.pill, { backgroundColor: off ? 'transparent' : t.press.pillBg, borderColor: off ? t.press.disabledLabel : t.outline }]}>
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
  const c = k.r + 4
  const d = t.domed ? k.depth : 2
  // Off (sound muted): a plain surface sticker instead of a pink one, so the state reads without relying on opacity.
  const fill = props.dim ? t.press.disabledTop : tone.top
  return (
    <Pressable {...pp} style={{ position: 'absolute', left: k.cx - c, top: k.cy - c, width: 2 * c, height: 2 * c + k.depth }}>
      <Svg width={2 * c} height={2 * c + k.depth} style={StyleSheet.absoluteFill}>
        <Circle cx={c} cy={c + d} r={k.r - 1} fill={tone.side} stroke={t.outline} strokeWidth={2} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 2 * c, height: 2 * c, alignItems: 'center', justifyContent: 'center' }, cap]}>
        <Svg width={2 * c} height={2 * c} style={StyleSheet.absoluteFill}>
          <Circle cx={c} cy={c} r={k.r - 1} fill={fill} stroke={t.outline} strokeWidth={2} />
        </Svg>
        <Text style={[s.glyph, { color: props.dim ? t.press.disabledLabel : tone.glyph }]}>{glyph}</Text>
        {props.children}
      </Animated.View>
    </Pressable>
  )
}

const s = StyleSheet.create({
  pillRow: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14 },
  label: { fontFamily: POP_FONT.label, fontSize: 19, textTransform: 'uppercase', letterSpacing: 0.6, flexShrink: 1 },
  pill: { borderRadius: 100, borderWidth: 2, paddingHorizontal: 9, paddingVertical: 2, flexShrink: 0, maxWidth: 120 },
  pillText: { fontFamily: POP_FONT.label, fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase' },
  glyph: { fontFamily: POP_FONT.label, fontSize: 18 },
})
