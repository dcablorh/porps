/**
 * Accelerometer tilt (console-spec §8 row 13b). Visual only: it never touches bet state or any input handler.
 *
 *  - expo-sensors Accelerometer at 30 Hz (no permission on Android below 200 Hz), samples throttled to >= 30 ms.
 *  - The "resting pose" is a slow running average of the readings (~7 s), so tilt means "away from how you hold
 *    the phone", not an absolute angle. Deviation is low-passed (alpha 0.15), mapped ±0.3 g -> ±1 and clamped.
 *  - The two normalised values (roll, pitch) are RN Animated values driven by a short timing per sample on the
 *    native driver, so nothing re-renders. Consumers interpolate them: device rotateX/Y ±3° (perspective 1100),
 *    screen-content parallax ±1.5 dp, a sheen band on the deck and the highlight on the domed keys.
 *  - Off (values glide back to 0) on Low-data, reduce-motion, when the app isn't active, on web or when the sensor
 *    is missing. Frozen while a finger is down so controls never move under a touch.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppState, Animated, Easing, Platform, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { Accelerometer } from 'expo-sensors'
import { STEP, stepTilt } from './tilt-math'

export interface Tilt {
  /** -1..1, positive = the device's right edge came up. */
  roll: Animated.Value
  /** -1..1, positive = the device's top edge came up. */
  pitch: Animated.Value
}

const INTERVAL_MS = 33 // ~30 Hz
const MIN_GAP_MS = 30

const TiltContext = createContext<Tilt | null>(null)
export const TiltProvider = ({ tilt, children }: { tilt: Tilt; children: ReactNode }) => (
  <TiltContext.Provider value={tilt}>{children}</TiltContext.Provider>
)
/** The shared tilt values, or null outside the console (consumers then render static). */
export const useTilt = () => useContext(TiltContext)

const clamp = (v: number) => Math.max(-1, Math.min(1, v))

export function useDeviceTilt(enabled: boolean) {
  const tilt = useMemo<Tilt>(() => ({ roll: new Animated.Value(0), pitch: new Animated.Value(0) }), [])
  const [active, setActive] = useState(AppState.currentState === 'active')
  const frozen = useRef(false)

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'))
    return () => sub.remove()
  }, [])

  // Preview builds only (EXPO_PUBLIC_CONSOLE_PREVIEW=1): lets the screenshot script poke the tilt on web, where there is no sensor.
  useEffect(() => {
    if (Platform.OS !== 'web' || process.env.EXPO_PUBLIC_CONSOLE_PREVIEW !== '1') return
    const w = globalThis as unknown as { __porpsTilt?: (roll: number, pitch: number) => void }
    w.__porpsTilt = (roll, pitch) => {
      tilt.roll.setValue(clamp(roll))
      tilt.pitch.setValue(clamp(pitch))
    }
    return () => {
      delete w.__porpsTilt
    }
  }, [tilt])

  const run = enabled && active && Platform.OS !== 'web'
  useEffect(() => {
    const glide = (v: Animated.Value, to: number) =>
      Animated.timing(v, { toValue: to, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: true }).start()
    if (!run) {
      glide(tilt.roll, 0)
      glide(tilt.pitch, 0)
      return
    }
    let cancelled = false
    let sub: { remove: () => void } | undefined
    const st = { bx: 0, by: 0, roll: 0, pitch: 0, init: false }
    let last = 0
    let sentRoll = 0
    let sentPitch = 0
    Accelerometer.isAvailableAsync()
      .then((ok) => {
        if (!ok || cancelled) return
        Accelerometer.setUpdateInterval(INTERVAL_MS)
        sub = Accelerometer.addListener(({ x, y }) => {
          const now = Date.now()
          if (now - last < MIN_GAP_MS) return
          last = now
          stepTilt(st, x, y)
          if (frozen.current) return
          const push = (v: Animated.Value, to: number) =>
            Animated.timing(v, { toValue: to, duration: 90, easing: Easing.linear, useNativeDriver: true }).start()
          if (Math.abs(st.roll - sentRoll) >= STEP) push(tilt.roll, (sentRoll = st.roll))
          if (Math.abs(st.pitch - sentPitch) >= STEP) push(tilt.pitch, (sentPitch = st.pitch))
        })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      sub?.remove()
    }
  }, [run, tilt])

  /** Spread on the device root: bubbling touch events freeze the tilt while any finger is down. */
  const touchProps = useMemo(
    () => ({
      onTouchStart: () => {
        frozen.current = true
      },
      onTouchEnd: () => {
        frozen.current = false
      },
      onTouchCancel: () => {
        frozen.current = false
      },
    }),
    [],
  )
  return { tilt, touchProps }
}

/** Soft diagonal sheen across the deck card that slides with the roll. Clipped to the deck, under the controls. */
export function DeckSheen({
  left,
  top,
  width,
  height,
  radius,
}: {
  left: number
  top: number
  width: number
  height: number
  radius: number
}) {
  const tilt = useTilt()
  if (!tilt) return null
  const band = 110
  const travel = width * 0.42
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left, top, width, height, borderRadius: radius, overflow: 'hidden' }}
    >
      <Animated.View
        style={{
          position: 'absolute',
          left: width / 2 - band / 2,
          top: -height * 0.25,
          width: band,
          height: height * 1.5,
          transform: [
            { translateX: tilt.roll.interpolate({ inputRange: [-1, 1], outputRange: [-travel, travel] }) },
            { rotate: '18deg' },
          ],
        }}
      >
        <Svg width={band} height={height * 1.5}>
          <Defs>
            <LinearGradient id="deckSheen" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#1a1a1a" stopOpacity={0} />
              <Stop offset="0.3" stopColor="#1a1a1a" stopOpacity={0.035} />
              <Stop offset="0.5" stopColor="#fff" stopOpacity={0.4} />
              <Stop offset="0.7" stopColor="#1a1a1a" stopOpacity={0.035} />
              <Stop offset="1" stopColor="#1a1a1a" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={band} height={height * 1.5} fill="url(#deckSheen)" />
        </Svg>
      </Animated.View>
    </View>
  )
}
