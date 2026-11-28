/**
 * Spring helper on React Native's built-in Animated (native driver for transforms).
 * Reanimated is only pinned in package.json overrides, not installed; adding it now would
 * force a native rebuild before the APK freeze, so the deck uses Animated. Swap here later.
 */
import { useEffect, useState } from 'react'
import { AccessibilityInfo, Animated } from 'react-native'

export interface SpringCfg {
  damping: number
  stiffness: number
  mass?: number
}

export function springTo(v: Animated.Value, toValue: number, cfg: SpringCfg, instant: boolean) {
  if (instant) {
    v.stopAnimation()
    v.setValue(toValue)
    return
  }
  Animated.spring(v, { toValue, damping: cfg.damping, stiffness: cfg.stiffness, mass: cfg.mass ?? 1, useNativeDriver: true }).start()
}

/** ReduceMotion.System equivalent. */
export function useReduceMotion() {
  const [on, setOn] = useState(false)
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setOn).catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setOn)
    return () => sub.remove()
  }, [])
  return on
}
