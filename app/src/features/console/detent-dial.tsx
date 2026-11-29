/**
 * DetentDial → physical knobs (console-spec §4, §8 rows 9–11): five detents at −120/−60/0/+60/+120°.
 * Drag any direction (right/up = increase, 28dp per detent) or tap a half. Snaps live, one
 * detent haptic per step; past either end the knob bumps 6° (Rigid), a refused detent bumps
 * with the Warning haptic. Cylinder look: side + top + 40 knurl ticks; the highlight does not
 * rotate (fixed light). ModeKnob = tick-ball face tilting 0.25× the dial; StakeKnob = value.
 */
import { useEffect, useRef, useState } from 'react'
import { Animated, PanResponder, Platform, StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, Ellipse, G, Line, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg'
import { hDetent, hRigid, hWarn } from '../solgo/modes/haptic'
import { dialRate, sfx } from '../solgo/modes/sfx'
import { DIAL_ANGLES } from './console-geometry'
import { useConsoleTheme } from './console-theme'
import { springTo, useReduceMotion } from './motion'

/**
 * Opt-in Three.js knob body (native only, EXPO_PUBLIC_CONSOLE_3D=1 at build time). The flag is a literal env
 * comparison so Metro drops the require (three / expo-gl stay out of the bundle) when it is off. The SVG knob is
 * used for Low-data, reduce-motion and if GL fails.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Knob3D: typeof import('./knob-3d').Knob3D | null = process.env.EXPO_PUBLIC_CONSOLE_3D === '1' && Platform.OS !== 'web' ? require('./knob-3d').Knob3D : null

const STEP = 28
const SPRING = { damping: 16, stiffness: 280, mass: 0.6 }
const INK = '#1a1a1a'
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
  /** Long-press (~450ms without turning): explain the control. The release then does nothing. */
  onHold?: () => void
}

const KNURL = Array.from({ length: 40 }, (_, i) => {
  const t = (i * 9 * Math.PI) / 180
  return { x1: 50 + 31.5 * Math.sin(t), y1: 50 - 31.5 * Math.cos(t), x2: 50 + 35 * Math.sin(t), y2: 50 - 35 * Math.cos(t) }
})

const GREY = { top: '#cfcbc7', side: '#9b9791' }

function KnobArt({ kind, label, off, lowData, layer }: { kind: 'mode' | 'stake'; label: string; off?: boolean; lowData?: boolean; layer: 'base' | 'spin' | 'face' | 'top' }) {
  const th = useConsoleTheme()
  const tone = off ? GREY : kind === 'mode' ? th.modeKnob : th.stakeKnob
  const gid = `kt${kind}`
  return (
    <Svg width={100} height={110} viewBox="0 0 100 110" style={StyleSheet.absoluteFill}>
      {layer === 'base' ? (
        <>
          {th.domed && !lowData ? <Ellipse cx={52} cy={50 + H + 4} rx={R + 2} ry={R} fill={INK} fillOpacity={0.22} /> : null}
          <Circle cx={50} cy={50 + H} r={R} fill={tone.side} stroke={INK} strokeWidth={2.5} />
          <Rect x={50 - R} y={50} width={2 * R} height={H} fill={tone.side} />
        </>
      ) : null}
      {layer === 'spin' ? (
        <>
          <Circle cx={50} cy={50} r={R} fill={tone.top} stroke={INK} strokeWidth={2.5} />
          {th.domed && !lowData
            ? KNURL.map((k, i) => <Line key={i} {...k} stroke={INK} strokeOpacity={0.38} strokeWidth={1.6} />)
            : null}
          {kind === 'mode' ? <Path d="M50 15 l-5 8 h10 z" fill={INK} /> : <Circle cx={50} cy={20.5} r={4} fill="#f9f5f2" stroke={INK} strokeWidth={1.6} />}
        </>
      ) : null}
      {layer === 'face' && kind === 'mode' ? (
        <G opacity={off ? 0.5 : 1}>
          <Ellipse cx={40} cy={44} rx={3.6} ry={4.8} fill={INK} />
          <Ellipse cx={60} cy={44} rx={3.6} ry={4.8} fill={INK} />
          <Circle cx={41.2} cy={42.4} r={1.2} fill="#fff" />
          <Circle cx={61.2} cy={42.4} r={1.2} fill="#fff" />
          <Path d="M38 56 Q50 66 62 56" fill="none" stroke={INK} strokeWidth={3.6} strokeLinecap="round" />
          <Ellipse cx={33} cy={54} rx={4} ry={2.4} fill="#ac4f98" fillOpacity={0.55} />
          <Ellipse cx={67} cy={54} rx={4} ry={2.4} fill="#ac4f98" fillOpacity={0.55} />
        </G>
      ) : null}
      {layer === 'top' ? (
        <>
          {th.domed && !lowData ? (
            <>
              <Defs>
                <RadialGradient id={gid} cx="0.36" cy="0.3" r="0.8">
                  <Stop offset="0" stopColor="#fff" stopOpacity={0.55} />
                  <Stop offset="0.45" stopColor="#fff" stopOpacity={0} />
                  <Stop offset="1" stopColor={INK} stopOpacity={0.18} />
                </RadialGradient>
              </Defs>
              <Circle cx={50} cy={50} r={R} fill={`url(#${gid})`} />
              <G rotation={-35} originX={38} originY={33}>
                <Ellipse cx={38} cy={33} rx={11} ry={6} fill="#fff" fillOpacity={0.45} />
              </G>
            </>
          ) : null}
          {kind === 'stake' ? (
            <SvgText x={50} y={label.length > 2 ? 57 : 58} textAnchor="middle" fontFamily="sans-serif" fontWeight="900" fontSize={label.length > 2 ? 20 : 24} fill={off ? 'rgba(26,26,26,0.45)' : th.stakeValue} stroke={off ? undefined : INK} strokeWidth={off ? 0 : 3} strokeLinejoin="round">
              {label}
            </SvgText>
          ) : null}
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
  const tone3d = off ? GREY : kind === 'mode' ? th.modeKnob : th.stakeKnob
  const reduce = useReduceMotion()
  const use3d = !!Knob3D && !failed3d && !lowData && !reduce
  const p = useRef(props)
  const instant = useRef(false)
  useEffect(() => {
    p.current = props
    instant.current = !!lowData || reduce
  })
  const start = useRef(index)
  const cur = useRef(index)
  const moved = useRef(false)
  const held = useRef(false)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clearHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current)
    holdTimer.current = null
  }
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
    hDetent()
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
        held.current = false
        clearHold()
        if (p.current.onHold)
          holdTimer.current = setTimeout(() => {
            if (moved.current) return
            held.current = true
            p.current.onHold?.()
          }, 450)
        bumped.current = false
        sinkTo(1)
        if (p.current.disabled) {
          hWarn()
          sfx('knob-locked')
          bump(1)
        }
        start.current = cur.current
      },
      onPanResponderMove: (_, g) => {
        if (p.current.disabled) return
        if (Math.abs(g.dx) >= 6 || Math.abs(g.dy) >= 6) {
          moved.current = true
          clearHold()
        }
        if (held.current) return
        go(start.current + Math.round((g.dx - g.dy) / STEP))
      },
      onPanResponderRelease: (e, g) => {
        sinkTo(0)
        clearHold()
        if (held.current) return
        if (p.current.disabled) return
        if (!moved.current && Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6) go(cur.current + (e.nativeEvent.locationX < 50 ? -1 : 1))
        p.current.onCommit?.(cur.current)
      },
      onPanResponderTerminate: () => {
        sinkTo(0)
        clearHold()
        if (!p.current.disabled) p.current.onCommit?.(cur.current)
      },
    }),
  )

  const spin = { transform: [{ rotate: rot.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] }) }] }
  const tilt = { transform: [{ rotate: rot.interpolate({ inputRange: [-360, 360], outputRange: ['-90deg', '90deg'] }) }] }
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
            {kind === 'mode' ? (
              <Animated.View style={[StyleSheet.absoluteFill, tilt]}>
                <KnobArt {...art} layer="face" />
              </Animated.View>
            ) : null}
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
