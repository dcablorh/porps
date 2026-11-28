/**
 * SwitchLever (console-spec §3): UP / NEUTRAL / DOWN with PanResponder + Reanimated 4.
 * Latched modes keep the detent (Up/Down, Moonshot); momentary modes fire and spring back
 * (Range nudges, Lucky spin, Arcade tap). No gesture-handler dependency; RN Animated springs
 * (native driver) stand in for Reanimated, which is not installed (see motion.ts).
 */
import { useEffect, useRef } from 'react'
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native'
import { springTo, useReduceMotion } from './motion'
import { hHeavy, hMedium, hSelect, hWarn } from '../solgo/modes/haptic'
import { useConsoleTheme } from './console-theme'

export type LeverPos = 'up' | 'neutral' | 'down'
export type LeverFire = Exclude<LeverPos, 'neutral'>

const TRAVEL = 44
const ENGAGE = 30
const OVER = 6
const POS_Y: Record<LeverPos, number> = { up: -TRAVEL, neutral: 0, down: TRAVEL }
const SPRING = { damping: 18, stiffness: 320, mass: 0.6 }
export const leverZoneOf = (y: number): LeverPos => (y <= -ENGAGE ? 'up' : y >= ENGAGE ? 'down' : 'neutral')
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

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
  const p = useRef(props)
  p.current = props
  const y = useRef(new Animated.Value(props.momentary ? 0 : POS_Y[props.value])).current
  const reduce = useReduceMotion()
  const instant = useRef(false)
  instant.current = !!props.lowData || reduce
  const jsY = useRef(props.momentary ? 0 : POS_Y[props.value])
  const startY = useRef(0)
  const zone = useRef<LeverPos>(props.momentary ? 'neutral' : props.value)

  const animateTo = (to: number) => {
    springTo(y, to, SPRING, instant.current)
  }
  const settle = (to: LeverPos) => {
    jsY.current = POS_Y[to]
    animateTo(POS_Y[to])
  }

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

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dy) > 3,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        if (p.current.disabled) {
          hWarn()
          return
        }
        startY.current = jsY.current
      },
      onPanResponderMove: (_, gs) => {
        if (p.current.disabled) return
        const v = clamp(startY.current + gs.dy, -TRAVEL - OVER, TRAVEL + OVER)
        jsY.current = v
        y.setValue(v)
        const z = leverZoneOf(v)
        if (z !== zone.current) {
          zone.current = z
          if (z === 'neutral') hSelect()
          else hHeavy()
        }
      },
      onPanResponderRelease: () => {
        if (p.current.disabled) return
        const z = zone.current
        if (p.current.momentary) {
          if (z !== 'neutral') {
            hMedium()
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
  ).current

  /** Tap-to-set from the ▲ UP / ▼ DN labels, and TalkBack actions. */
  const tapSet = (to: LeverPos) => {
    if (p.current.disabled) return hWarn()
    if (p.current.momentary) {
      if (to === 'neutral') return
      hMedium()
      p.current.onFire?.(to)
      return
    }
    if (to === 'neutral') hSelect()
    else hHeavy()
    zone.current = to
    settle(to)
    if (to !== p.current.value) {
      p.current.onChange?.(to)
      vetoCheck()
    }
  }

  const knob = { transform: [{ translateY: y }] }
  const { g } = props
  const t = useConsoleTheme().lever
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
        <Animated.View style={[s.knobWrap, knob]} pointerEvents="none">
          {!props.lowData && t.plate ? <View style={[s.knobPlate, { left: t.plateOffset, top: t.plateOffset, backgroundColor: t.plate }]} /> : null}
          <View style={[s.knob, { backgroundColor: t.face, borderColor: t.border }]}>
            {t.dome && !props.lowData ? <View style={[s.dome, { backgroundColor: t.dome }]} /> : null}
            <View style={[s.grip, { backgroundColor: t.grip }]} />
          </View>
        </Animated.View>
      </View>
      <Pressable accessibilityLabel="Lever up" onPress={() => tapSet('up')} style={[s.label, { left: g.cx + 24, top: g.up - 16 }]} />
      <Pressable accessibilityLabel="Lever down" onPress={() => tapSet('down')} style={[s.label, { left: g.cx + 24, top: g.down - 16 }]} />
    </>
  )
}

const s = StyleSheet.create({
  hit: { position: 'absolute', width: 64, height: 148, alignItems: 'center', justifyContent: 'center' },
  knobWrap: { width: 44, height: 44 },
  knobPlate: { position: 'absolute', left: 3, top: 3, width: 44, height: 44, borderRadius: 22, backgroundColor: '#ac4f98' },
  knob: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#f4ed36', borderWidth: 3, borderColor: '#1a1a1a', alignItems: 'center', justifyContent: 'center' },
  dome: { position: 'absolute', top: 4, left: 8, width: 18, height: 10, borderRadius: 6 },
  grip: { width: 20, height: 5, borderRadius: 3, backgroundColor: '#1a1a1a' },
  label: { position: 'absolute', width: 48, height: 32 },
})
