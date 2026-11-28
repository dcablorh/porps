/**
 * DetentDial (console-spec §4): five detents at −120/−60/0/+60/+120°. Drag any direction
 * (right/up = increase, 28dp per detent) or tap a half (left −1, right +1). Snaps live,
 * one selection haptic per detent. Shared by StakeDial (hi-vis yellow) and ModeDial (bone).
 */
import { useEffect, useRef } from 'react'
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native'
import { springTo, useReduceMotion } from './motion'
import { hSelect, hWarn } from '../solgo/modes/haptic'
import { DIAL_ANGLES } from './console-geometry'
import { useConsoleTheme, type KeyFace } from './console-theme'

const STEP = 28
const SPRING = { damping: 16, stiffness: 280 }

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
  /** Greyed rotor with a "—" label (StakeDial in Arcade). */
  off?: boolean
  isAllowed?: (i: number) => boolean
  /** Which themed key face the rotor uses. */
  face?: 'stake' | 'mode'
  lowData?: boolean
  a11yLabel: string
  testID?: string
}

export function DetentDial<T>(props: DetentDialProps<T>) {
  const { center, items, index, disabled, off, face = 'stake', lowData } = props
  const theme = useConsoleTheme()
  const k: KeyFace = off ? theme.offRotor : face === 'mode' ? theme.modeRotor : theme.stakeRotor
  const rot = useRef(new Animated.Value(DIAL_ANGLES[index] ?? 0)).current
  const reduce = useReduceMotion()
  const p = useRef(props)
  p.current = props
  const start = useRef(index)
  const cur = useRef(index)
  const moved = useRef(false)

  useEffect(() => {
    cur.current = index
    const a = DIAL_ANGLES[index] ?? 0
    springTo(rot, a, SPRING, !!lowData || reduce)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, lowData])

  const go = (raw: number) => {
    const i = Math.min(items.length - 1, Math.max(0, raw))
    if (i === cur.current) return
    const allowed = p.current.isAllowed ?? (() => true)
    if (!allowed(i)) {
      // Stop at the highest allowed detent in that direction.
      hWarn()
      return
    }
    cur.current = i
    hSelect()
    p.current.onIndex(i)
  }

  const r = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        moved.current = false
        if (p.current.disabled) hWarn()
        start.current = cur.current
      },
      onPanResponderMove: (_, g) => {
        if (p.current.disabled) return
        if (Math.abs(g.dx) >= 6 || Math.abs(g.dy) >= 6) moved.current = true
        go(start.current + Math.round((g.dx - g.dy) / STEP))
      },
      onPanResponderRelease: (e, g) => {
        if (p.current.disabled) return
        if (!moved.current && Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6) go(cur.current + (e.nativeEvent.locationX < 50 ? -1 : 1))
        p.current.onCommit?.(cur.current)
      },
      onPanResponderTerminate: () => {
        if (!p.current.disabled) p.current.onCommit?.(cur.current)
      },
    }),
  ).current

  const ptr = { transform: [{ rotate: rot.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] }) }] }
  const label = off ? '—' : (items[index]?.label ?? '')
  const a = (((DIAL_ANGLES[index] ?? 0) - 90) * Math.PI) / 180
  const dot = { left: center.cx + 43.5 * Math.cos(a) - 4, top: center.cy + 43.5 * Math.sin(a) - 4 }

  return (
    <>
      {!off ? <View pointerEvents="none" style={[s.dot, dot, { backgroundColor: theme.tickDot }]} /> : null}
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
        <View pointerEvents="none" style={s.rotorBox}>
          {!lowData && k.plate ? <View style={[s.rotorPlate, { left: k.plateOffset, top: k.plateOffset, backgroundColor: k.plate }]} /> : null}
          <View style={[s.rotor, { backgroundColor: k.face, borderColor: k.border }]}>
            {k.dome && !lowData ? <View style={[s.dome, { backgroundColor: k.dome }]} /> : null}
            <Animated.View style={[StyleSheet.absoluteFill, ptr]}>
              <View style={[s.pointer, { backgroundColor: theme.pointer }, off && { opacity: 0.4 }]} />
            </Animated.View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[s.label, { fontSize: label.length > 3 ? 15 : 20 }, off && { color: 'rgba(26,26,26,0.45)' }]}>
              {label}
            </Text>
          </View>
        </View>
      </View>
    </>
  )
}

const s = StyleSheet.create({
  hit: { position: 'absolute', width: 100, height: 100, alignItems: 'center', justifyContent: 'center' },
  rotorBox: { width: 68, height: 68 },
  rotorPlate: { position: 'absolute', left: 4, top: 4, width: 68, height: 68, borderRadius: 34, backgroundColor: '#ac4f98' },
  rotor: { width: 68, height: 68, borderRadius: 34, borderWidth: 3, borderColor: '#1a1a1a', alignItems: 'center', justifyContent: 'center' },
  pointer: { position: 'absolute', top: 4, left: 28.5 - 3, width: 5, height: 14, borderRadius: 2.5, backgroundColor: '#1a1a1a' },
  dome: { position: 'absolute', top: 6, left: 14, width: 34, height: 16, borderRadius: 10 },
  label: { fontWeight: '900', color: '#1a1a1a', textTransform: 'uppercase', letterSpacing: -0.3, maxWidth: 58, textAlign: 'center' },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: '#f4ed36', borderWidth: 2, borderColor: '#1a1a1a' },
})
