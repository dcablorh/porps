/**
 * DetentDial → physical knobs (console-spec §4, §8 rows 9–11): five detents at −120/−60/0/+60/+120°.
 * Drag any direction (right/up = increase, 28dp per detent) or tap a half. Snaps live, one
 * detent haptic per step; past either end the knob bumps 6° (Rigid), a refused detent bumps
 * with the Warning haptic. Cylinder look: side + top + 40 knurl ticks; the highlight does not
 * rotate (fixed light). Both knobs print their value upright in the centre (mode short name / stake).
 */
import { useEffect, useRef, useState } from 'react'
import { Animated, PanResponder, Platform, StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, Ellipse, Line, LinearGradient, Rect, Stop, Text as SvgText } from 'react-native-svg'
import { hDetent, hGrab, hRigid, hStakeDetent, hWarn } from '../solgo/modes/haptic'
import { dialRate, sfx } from '../solgo/modes/sfx'
import { DIAL_ANGLES } from './console-geometry'
import { useConsoleTheme } from './console-theme'
import { springTo, useReduceMotion } from './motion'

/** Opt-in Three.js knob body (native only). Required lazily so three / expo-gl never load into builds that don't use it. */
const KNOB_3D = Platform.OS !== 'web' && process.env.EXPO_PUBLIC_CONSOLE_3D === '1'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Knob3D: typeof import('./knob-3d').Knob3D | null = KNOB_3D ? require('./knob-3d').Knob3D : null

const STEP = 28
const SPRING = { damping: 16, stiffness: 280, mass: 0.6 }
const R = 36
const H = 7

export interface DialItem<T> {
  value: T
  label: string
}

export interface DetentDialProps<T> {
  center: { cx: number; cy: number }
  items: DialItem<T>[]
  index: number
  onIndex: (i: number) => void
  /** Fires once on release (ModeDial navigates here, never while scrubbing). */
  onCommit?: (i: number) => void
  disabled?: boolean
  /** Greyscale knob with a "—" label (StakeKnob in Arcade). */
  off?: boolean
  isAllowed?: (i: number) => boolean
  kind: 'mode' | 'stake'
  lowData?: boolean
  a11yLabel: string
  testID?: string
}

/** Fine ridges on the knob rim (60 of them, 6° apart): the grip you'd feel on a real machined knob. */
const RIDGES = Array.from({ length: 60 }, (_, i) => {
  const t = (i * 6 * Math.PI) / 180
  return { x1: 50 + 32.5 * Math.sin(t), y1: 50 - 32.5 * Math.cos(t), x2: 50 + 35.5 * Math.sin(t), y2: 50 - 35.5 * Math.cos(t) }
})

const GREY = { top: '#4a4a50', side: '#2a2a2e', glyph: '#5a5a60' }
const SHADOW = '#2b2350'

/**
 * Studio knob: a matte machined cap with a ridged rim, a recessed face, one coloured pointer line and the
 * current value printed upright in the middle. No gloss blobs, no faces. Layers: base (side + shadow, still),
 * spin (cap, ridges, pointer: turns with the knob), top (value label: stays upright).
 */
function KnobArt({ label, off, lowData, layer, kind }: { kind: 'mode' | 'stake'; label: string; off?: boolean; lowData?: boolean; layer: 'base' | 'spin' | 'top' }) {
  const th = useConsoleTheme()
  const tone = off ? GREY : kind === 'mode' ? th.modeKnob : th.stakeKnob
  const rich = th.domed && !lowData
  return (
    <Svg width={100} height={110} viewBox="0 0 100 110" style={StyleSheet.absoluteFill}>
      {layer === 'base' ? (
        <>
          {rich ? <Ellipse cx={51} cy={50 + H + 4} rx={R} ry={R - 1} fill={SHADOW} fillOpacity={0.16} /> : null}
          <Circle cx={50} cy={50 + H} r={R} fill={tone.side} />
          <Rect x={50 - R} y={50} width={2 * R} height={H} fill={tone.side} />
        </>
      ) : null}
      {layer === 'spin' ? (
        <>
          <Circle cx={50} cy={50} r={R} fill={tone.top} />
          {rich ? RIDGES.map((k, i) => <Line key={i} {...k} stroke={tone.side} strokeOpacity={0.7} strokeWidth={1.2} strokeLinecap="round" />) : null}
          {/* recessed face: a slightly darker ring, then the flat top */}
          <Circle cx={50} cy={50} r={29.5} fill={tone.side} fillOpacity={0.35} />
          <Circle cx={50} cy={50.6} r={28} fill={tone.top} />
          <Line x1={50} y1={23.5} x2={50} y2={31} stroke={off ? tone.side : tone.glyph} strokeWidth={3.4} strokeLinecap="round" />
        </>
      ) : null}
      {layer === 'top' ? (
        <>
          {rich ? (
            <>
              <Defs>
                <LinearGradient id={`kl${kind}`} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#fff" stopOpacity={0.1} />
                  <Stop offset="0.55" stopColor="#fff" stopOpacity={0} />
                  <Stop offset="1" stopColor="#000" stopOpacity={0.06} />
                </LinearGradient>
              </Defs>
              <Circle cx={50} cy={50} r={R} fill={`url(#kl${kind})`} />
            </>
          ) : null}
          <SvgText
            x={50}
            y={kind === 'stake' ? 57 : 54}
            textAnchor="middle"
            fontFamily="monospace"
            fontWeight="700"
            letterSpacing={kind === 'mode' ? 0.6 : 0}
            fontSize={kind === 'stake' ? (label.length > 2 ? 18 : 21) : label.length > 5 ? 10 : 11}
            fill={off ? 'rgba(245,245,245,0.35)' : th.stakeValue}
          >
            {label}
          </SvgText>
        </>
      ) : null}
    </Svg>
  )
}

export function DetentDial<T>(props: DetentDialProps<T>) {
  const { center, items, index, disabled, off, kind, lowData } = props
  const [rot] = useState(() => new Animated.Value(DIAL_ANGLES[index] ?? 0))
  const [sink] = useState(() => new Animated.Value(0))
  const th = useConsoleTheme()
  const [failed3d, setFailed3d] = useState(false)
  const use3d = !!Knob3D && !failed3d && !lowData
  const tone3d = off ? GREY : kind === 'mode' ? th.modeKnob : th.stakeKnob
  const reduce = useReduceMotion()
  const p = useRef(props)
  const instant = useRef(false)
  useEffect(() => {
    p.current = props
    instant.current = !!lowData || reduce
  })
  const start = useRef(index)
  const cur = useRef(index)
  const moved = useRef(false)
  const bumped = useRef(false)

  useEffect(() => {
    cur.current = index
    springTo(rot, DIAL_ANGLES[index] ?? 0, SPRING, instant.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, lowData])

  /** Overshoot 6° past the detent, then spring back (stiffness 600 → 280). */
  const bump = (dir: 1 | -1) => {
    if (instant.current) return
    const a = DIAL_ANGLES[cur.current] ?? 0
    Animated.sequence([
      Animated.spring(rot, { toValue: a + dir * 6, damping: 16, stiffness: 600, mass: 0.6, useNativeDriver: true }),
      Animated.spring(rot, { toValue: a, damping: 16, stiffness: 280, mass: 0.6, useNativeDriver: true }),
    ]).start()
  }

  const go = (raw: number) => {
    const last = items.length - 1
    const i = Math.min(last, Math.max(0, raw))
    if (raw !== i) {
      // Dragged past an end-stop: one bump per gesture entry.
      if (!bumped.current) {
        bumped.current = true
        hRigid()
        sfx('knob-end-bump')
        bump(raw > i ? 1 : -1)
      }
      if (i === cur.current) return
    } else bumped.current = false
    if (i === cur.current) return
    const allowed = p.current.isAllowed ?? (() => true)
    if (!allowed(i)) {
      hWarn()
      sfx('knob-locked')
      if (!bumped.current) {
        bumped.current = true
        bump(i > cur.current ? 1 : -1)
      }
      return
    }
    cur.current = i
    if (p.current.kind === 'stake') hStakeDetent(i)
    else hDetent()
    sfx('dial-tick', dialRate(i))
    p.current.onIndex(i)
  }

  const sinkTo = (v: number) => (instant.current ? sink.setValue(v) : Animated.spring(sink, { toValue: v, damping: 15, stiffness: 900, mass: 0.4, useNativeDriver: true }).start())

  // eslint-disable-next-line react-hooks/refs -- gesture callbacks read the latest props via refs only when the user interacts, never during render
  const [r] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        moved.current = false
        bumped.current = false
        sinkTo(1)
        if (!p.current.disabled) hGrab()
        if (p.current.disabled) {
          hWarn()
          sfx('knob-locked')
          bump(1)
        }
        start.current = cur.current
      },
      onPanResponderMove: (_, g) => {
        if (p.current.disabled) return
        if (Math.abs(g.dx) >= 6 || Math.abs(g.dy) >= 6) moved.current = true
        go(start.current + Math.round((g.dx - g.dy) / STEP))
      },
      onPanResponderRelease: (e, g) => {
        sinkTo(0)
        if (p.current.disabled) return
        if (!moved.current && Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6) go(cur.current + (e.nativeEvent.locationX < 50 ? -1 : 1))
        p.current.onCommit?.(cur.current)
      },
      onPanResponderTerminate: () => {
        sinkTo(0)
        if (!p.current.disabled) p.current.onCommit?.(cur.current)
      },
    }),
  )

  const spin = { transform: [{ rotate: rot.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] }) }] }
  const press = { transform: [{ translateY: sink.interpolate({ inputRange: [0, 1], outputRange: [0, 2] }) }] }
  const label = off ? '—' : (items[index]?.label ?? '')
  const art = { off, lowData, kind, label }

  return (
    <>
      <View
        {...r.panHandlers}
        testID={props.testID}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={props.a11yLabel}
        accessibilityState={{ disabled: !!disabled }}
        accessibilityValue={{ text: off ? 'Off' : (items[index]?.label ?? '') }}
        accessibilityActions={[
          { name: 'increment', label: 'Next' },
          { name: 'decrement', label: 'Previous' },
        ]}
        onAccessibilityAction={(e) => {
          if (disabled) return hWarn()
          go(cur.current + (e.nativeEvent.actionName === 'increment' ? 1 : -1))
          p.current.onCommit?.(cur.current)
        }}
        style={[s.hit, { left: center.cx - 50, top: center.cy - 50, opacity: disabled && !off ? 0.5 : 1 }]}
      >
        <View pointerEvents="none" style={s.box}>
          {use3d && Knob3D ? <Knob3D rot={rot} sink={sink} kind={kind} top={tone3d.top} side={tone3d.side} onFail={() => setFailed3d(true)} /> : <KnobArt {...art} layer="base" />}
          <Animated.View style={[StyleSheet.absoluteFill, press]}>
            {use3d ? null : (
              <Animated.View style={[StyleSheet.absoluteFill, spin]}>
                <KnobArt {...art} layer="spin" />
              </Animated.View>
            )}
            <KnobArt {...art} layer="top" />
          </Animated.View>
        </View>
      </View>
    </>
  )
}

const s = StyleSheet.create({
  hit: { position: 'absolute', width: 100, height: 100 },
  box: { position: 'absolute', left: 0, top: 0, width: 100, height: 110 },
})
