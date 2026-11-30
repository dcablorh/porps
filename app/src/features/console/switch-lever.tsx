/**
 * SwitchLever (console-spec §3, §8 rows 4–8): UP / NEUTRAL / DOWN, PanResponder + RN Animated
 * (native driver; Reanimated is not installed, see motion.ts). Thrown, the roller reads
 * slightly further away. Look: a yellow ribbed roller riding in a dark slot, no stem. Latched modes keep the detent (Up/Down, Moonshot); momentary modes fire and spring
 * back (Range nudges, Lucky spin, Arcade tap). Past ±46 the ball rubber-bands.
 */
import { useEffect, useRef, useState } from 'react'
import { Animated, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native'
import Svg, { G, Line, Rect } from 'react-native-svg'
import { hGrab, hHeavy, hMedium, hSelect, hWarn } from '../solgo/modes/haptic'
import { sfx } from '../solgo/modes/sfx'
import { LEVER_TRAVEL } from './console-geometry'
import { useConsoleTheme } from './console-theme'
import { useReduceMotion } from './motion'

/** Opt-in Three.js lever (native only). Required lazily so three / expo-gl never load into builds that don't use it. */
const LEVER_3D = Platform.OS !== 'web' && process.env.EXPO_PUBLIC_CONSOLE_3D === '1'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Lever3D: typeof import('./lever-3d').Lever3D | null = LEVER_3D ? require('./lever-3d').Lever3D : null

export type LeverPos = 'up' | 'neutral' | 'down'
export type LeverFire = Exclude<LeverPos, 'neutral'>

const TRAVEL = LEVER_TRAVEL
const ENGAGE = 30
const OVER = 6
const POS_Y: Record<LeverPos, number> = { up: -TRAVEL, neutral: 0, down: TRAVEL }
/** v2 snap spring: overshoots ~4dp past the detent and settles in ≈260ms. */
const SPRING = { damping: 14, stiffness: 420, mass: 0.6 }
/** Rib rows across the roller face (y in the 50×50 viewBox). */
const RIBS = [-10, -6, -2, 2, 6]
const SHADOW = '#2b2350'
export const leverZoneOf = (y: number): LeverPos => (y <= -ENGAGE ? 'up' : y >= ENGAGE ? 'down' : 'neutral')
/** 46 + 6·tanh(over/6) past the travel; 1:1 inside it. */
export const rubberBand = (raw: number) => {
  const a = Math.abs(raw)
  if (a <= TRAVEL) return raw
  return Math.sign(raw) * (TRAVEL + OVER * Math.tanh((a - TRAVEL) / OVER))
}

export interface SwitchLeverProps {
  g: { cx: number; mid: number; up: number; down: number }
  value: LeverPos
  momentary?: boolean
  disabled?: boolean
  lowData?: boolean
  onChange?: (p: LeverPos) => void
  onFire?: (p: LeverFire) => void
}


export function SwitchLever(props: SwitchLeverProps) {
  const th = useConsoleTheme()
  const [failed3d, setFailed3d] = useState(false)
  const use3d = !!Lever3D && !failed3d && !props.lowData
  const p = useRef(props)
  const [y] = useState(() => new Animated.Value(props.momentary ? 0 : POS_Y[props.value]))
  const [grab] = useState(() => new Animated.Value(1))
  const reduce = useReduceMotion()
  const instant = useRef(false)
  useEffect(() => {
    p.current = props
    instant.current = !!props.lowData || reduce
  })
  const jsY = useRef(props.momentary ? 0 : POS_Y[props.value])
  const startY = useRef(0)
  const zone = useRef<LeverPos>(props.momentary ? 'neutral' : props.value)

  const settle = (to: LeverPos) => {
    jsY.current = POS_Y[to]
    if (instant.current) {
      y.stopAnimation()
      y.setValue(POS_Y[to])
    } else Animated.spring(y, { toValue: POS_Y[to], ...SPRING, useNativeDriver: true }).start()
    setGrab(1)
  }
  const setGrab = (v: number) => Animated.timing(grab, { toValue: v, duration: instant.current ? 0 : 80, useNativeDriver: true }).start()

  useEffect(() => {
    const to: LeverPos = props.momentary ? 'neutral' : props.value
    zone.current = to
    settle(to)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value, props.momentary])

  /** A screen may refuse a detent (e.g. Moonshot has no neutral): spring back to its value. */
  const vetoCheck = () =>
    setTimeout(() => {
      const v = p.current.value
      if (!p.current.momentary && zone.current !== v) {
        zone.current = v
        settle(v)
      }
    }, 80)

  // eslint-disable-next-line react-hooks/refs -- gesture callbacks read the latest props via refs only when the user interacts, never during render
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dy) > 3,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        if (p.current.disabled) {
          hWarn()
          sfx('key-locked-thud')
          return
        }
        hGrab()
        sfx('lever-grab')
        setGrab(1.04)
        y.stopAnimation()
        startY.current = jsY.current
      },
      onPanResponderMove: (_, gs) => {
        if (p.current.disabled) return
        const v = rubberBand(startY.current + gs.dy)
        jsY.current = v
        y.setValue(v)
        const z = leverZoneOf(v)
        if (z !== zone.current) {
          zone.current = z
          if (z === 'neutral') {
            hSelect()
            sfx('lever-return-tick')
          } else {
            hHeavy()
            sfx(z === 'up' ? 'lever-clack-up' : 'lever-clack-down')
          }
        }
      },
      onPanResponderRelease: () => {
        if (p.current.disabled) return
        const z = zone.current
        if (p.current.momentary) {
          if (z !== 'neutral') {
            hMedium()
            sfx('lever-fire')
            p.current.onFire?.(z)
          }
          zone.current = 'neutral'
          settle('neutral')
        } else {
          settle(z)
          if (z !== p.current.value) {
            p.current.onChange?.(z)
            vetoCheck()
          }
        }
      },
      onPanResponderTerminate: () => {
        zone.current = p.current.momentary ? 'neutral' : p.current.value
        settle(zone.current)
      },
    }),
  )

  /** Tap-to-set from the ▲ UP / ▼ DN labels, and TalkBack actions. */
  const tapSet = (to: LeverPos) => {
    if (p.current.disabled) {
      sfx('key-locked-thud')
      return hWarn()
    }
    if (p.current.momentary) {
      if (to === 'neutral') return
      hMedium()
      sfx('lever-fire')
      p.current.onFire?.(to)
      return
    }
    if (to === 'neutral') {
      hSelect()
      sfx('lever-return-tick')
    } else {
      hHeavy()
      sfx(to === 'up' ? 'lever-clack-up' : 'lever-clack-down')
    }
    zone.current = to
    settle(to)
    if (to !== p.current.value) {
      p.current.onChange?.(to)
      vetoCheck()
    }
  }

  const { g } = props
  const throwScale = y.interpolate({ inputRange: [-TRAVEL - OVER, -TRAVEL, 0, TRAVEL, TRAVEL + OVER], outputRange: [0.94, 0.94, 1, 0.94, 0.94] })
  const ball = { transform: [{ translateY: y }, { scale: Animated.multiply(grab, throwScale) }] }
  const tone = th.leverBall
  return (
    <>
      <View
        style={[s.hit, { left: g.cx - 32, top: g.mid - 74, opacity: props.disabled ? 0.5 : 1 }]}
        {...responder.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Direction lever"
        accessibilityState={{ disabled: !!props.disabled }}
        accessibilityValue={{ text: props.momentary ? 'Springs back' : props.value === 'neutral' ? 'Neutral' : props.value === 'up' ? 'Up' : 'Down' }}
        accessibilityActions={[
          { name: 'increment', label: 'Up' },
          { name: 'decrement', label: 'Down' },
          { name: 'activate', label: 'Neutral' },
        ]}
        onAccessibilityAction={(e) => {
          const m = { increment: 'up', decrement: 'down', activate: 'neutral' } as const
          const to = m[e.nativeEvent.actionName as keyof typeof m]
          if (to) tapSet(to)
        }}
        testID="console-lever"
      >
        {/* ribbed roller riding in the slot (no stem): anchored at the slot centre */}
        {use3d && Lever3D ? <Lever3D y={y} grab={grab} ball={tone.top} travel={TRAVEL} width={64} height={148} onFail={() => setFailed3d(true)} /> : null}
        {use3d ? null : (
        <Animated.View pointerEvents="none" style={[s.ball, ball]}>
          <Svg width={50} height={50} viewBox="-25 -25 50 50">
            {th.domed && !props.lowData ? <Rect x={-15} y={-10} width={32} height={28} rx={8} fill={SHADOW} fillOpacity={0.35} /> : null}
            <Rect x={-16} y={-12} width={32} height={28} rx={8} fill={tone.side} />
            <Rect x={-16} y={-15} width={32} height={27} rx={8} fill={tone.top} />
            {th.domed && !props.lowData
              ? RIBS.map((ry, i) => (
                  <G key={ry}>
                    <Line x1={-12} x2={12} y1={ry} y2={ry} stroke={tone.side} strokeWidth={1.6} strokeLinecap="round" strokeOpacity={0.75} />
                    <Line x1={-12} x2={12} y1={ry - 1.3} y2={ry - 1.3} stroke="#fff" strokeWidth={0.8} strokeLinecap="round" strokeOpacity={i === 0 ? 0.6 : 0.35} />
                  </G>
                ))
              : null}
          </Svg>
        </Animated.View>
        )}
      </View>
      <Pressable accessibilityLabel="Lever up" onPress={() => tapSet('up')} style={[s.label, { left: g.cx + 24, top: g.up - 16 }]} />
      <Pressable accessibilityLabel="Lever down" onPress={() => tapSet('down')} style={[s.label, { left: g.cx + 24, top: g.down - 16 }]} />
    </>
  )
}

const s = StyleSheet.create({
  hit: { position: 'absolute', width: 64, height: 148, alignItems: 'center', justifyContent: 'center' },
  ball: { position: 'absolute', left: 32 - 25, top: 74 - 25, width: 50, height: 50 },
  label: { position: 'absolute', width: 48, height: 32 },
})
