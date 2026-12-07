import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg'
import { useReduceMotion } from '../../console/motion'
import { usePrefsState } from '../data-access/player-prefs'
import { LUCKY_TABLE } from '../data-access/modes'
import { hHeavy, hSelect } from './haptic'
import { sfx } from './sfx'
import { F, L } from './tokens'
import { liveStyles } from '../../theme/pop-theme'

/**
 * Opt-in Three.js rim, hub ring and glass sheen (native only, EXPO_PUBLIC_CONSOLE_3D=1 at build time). Literal env
 * comparison so Metro drops the require (three / expo-gl stay out of the bundle) when off. SVG-only for Low-data,
 * reduce-motion and if GL fails.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Wheel3D: typeof import('./wheel-3d').Wheel3D | null = process.env.EXPO_PUBLIC_CONSOLE_3D === '1' && Platform.OS !== 'web' ? require('./wheel-3d').Wheel3D : null

const N = LUCKY_TABLE.length // 16 equally likely slots (same table as the program)
const SEG = 360 / N
const SIZE = 300
const CX = SIZE / 2
/**
 * Four hues only, cycling around the 16 slots: Highlighter, recessed paper, Cloud Mist, Peach Wash. No fifth colour is
 * introduced for the wheel — the payout is read from the label, not from a colour code.
 */
const OUTER_PALETTE = [L.yellow, L.panel2, L.mint, L.pink]
/** Every wedge is light, so text is always Carbon. */
const LIGHT_WEDGE = new Set<string>([L.yellow, L.panel2, L.mint, L.pink])

function polar(r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180
  return { x: CX + r * Math.cos(a), y: CX + r * Math.sin(a) }
}
function wedge(r0: number, r1: number, a0: number, a1: number) {
  const p = [polar(r1, a0), polar(r1, a1), polar(r0, a1), polar(r0, a0)]
  return `M${p[0].x} ${p[0].y}A${r1} ${r1} 0 0 1 ${p[1].x} ${p[1].y}L${p[2].x} ${p[2].y}A${r0} ${r0} 0 0 0 ${p[3].x} ${p[3].y}Z`
}

export type WheelPhase = 'idle' | 'committing' | 'looping' | 'landing' | 'landed'
export interface WheelHandle {
  /** Spin at constant speed until `land` is called (commit confirmed, reveal in flight). */
  loop: () => void
  /** Decelerate onto table row `index`. Resolves once it has landed. */
  land: (index: number, opts?: { reducedMotion?: boolean }) => Promise<void>
  reset: () => void
}

/**
 * One wheel, two rings, same 16 slots as the on-chain table:
 * outer = payout multiplier, inner = strike offset against the player (bps).
 * The wheel never animates toward a guess: `land` is only called with the revealed index.
 */
export const LuckyWheel = forwardRef<WheelHandle, { onPressHub?: () => void; hubLabel: string; hubDisabled?: boolean }>(function LuckyWheel({ onPressHub, hubLabel, hubDisabled }, ref) {
  const [angle] = useState(() => new Animated.Value(0))
  const [failed3d, setFailed3d] = useState(false)
  const lowData = usePrefsState().prefs.lowData
  const reduce = useReduceMotion()
  const current = useRef(0)
  const lastSeg = useRef(0)
  const landing = useRef(false)
  const lastTick = useRef(0)

  useEffect(() => {
    const id = angle.addListener(({ value }) => {
      current.current = value
      if (!landing.current) return
      const seg = Math.floor(value / SEG)
      if (seg !== lastSeg.current) {
        lastSeg.current = seg
        hSelect()
        // Row 17: pitch follows the wheel's speed (shorter gap between ticks = higher).
        const t = Date.now()
        sfx('wheel-ratchet', Math.min(1.5, Math.max(0.75, 0.7 + 40 / Math.max(20, t - lastTick.current))))
        lastTick.current = t
      }
    })
    return () => angle.removeListener(id)
  }, [angle])

  useImperativeHandle(ref, () => ({
    loop() {
      landing.current = false
      angle.stopAnimation()
      // 1 rev / 600ms, effectively unbounded; stopped by land()/reset()
      Animated.timing(angle, { toValue: current.current + 360 * 2000, duration: 600 * 2000, easing: Easing.linear, useNativeDriver: true }).start()
    },
    land(index, opts) {
      return new Promise<void>((resolve) => {
        angle.stopAnimation((v) => {
          const from = v
          const want = -index * SEG // slot `index` centre goes under the 12 o'clock pointer
          const delta = (((want - from) % 360) + 360) % 360
          const to = from + 360 * 2 + delta
          landing.current = true
          Animated.timing(angle, {
            toValue: to,
            duration: opts?.reducedMotion ? 120 : 1800 /* spec §28: 1.8s landing */,
            easing: Easing.bezier(0.12, 0.8, 0.2, 1),
            useNativeDriver: true,
          }).start(() => {
            landing.current = false
            hHeavy()
            sfx('wheel-land')
            resolve()
          })
        })
      })
    },
    reset() {
      landing.current = false
      angle.stopAnimation()
      angle.setValue(0)
      current.current = 0
    },
  }))

  const segments = useMemo(
    () =>
      LUCKY_TABLE.map((row, i) => {
        const a0 = i * SEG - SEG / 2
        const a1 = i * SEG + SEG / 2
        const mid = i * SEG
        const outerFill = OUTER_PALETTE[i % OUTER_PALETTE.length]
        const lp = polar(122, mid)
        const ip = polar(78, mid)
        const inner = i % 2 === 0 ? L.panel2 : L.panel
        return (
          <G key={i}>
            <Path d={wedge(104, 148, a0, a1)} fill={outerFill} stroke={L.line} strokeWidth={2} />
            <Path d={wedge(48, 104, a0, a1)} fill={inner} stroke={L.line} strokeWidth={1.5} />
            <SvgText x={lp.x} y={lp.y} fontSize={13} fontFamily={F.mono} fill={LIGHT_WEDGE.has(outerFill) ? L.ink : '#ffffff'} textAnchor="middle" alignmentBaseline="middle" rotation={mid} origin={`${lp.x}, ${lp.y}`}>
              {`${row.multiplier / 10_000}x`}
            </SvgText>
            <SvgText x={ip.x} y={ip.y} fontSize={9} fontFamily={F.mono} fill={L.text} textAnchor="middle" alignmentBaseline="middle" rotation={mid} origin={`${ip.x}, ${ip.y}`}>
              {row.offsetBps === 0 ? '0' : `${(row.offsetBps / 100).toFixed(2)}%`}
            </SvgText>
          </G>
        )
      }),
    [],
  )

  const rotate = angle.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] })

  return (
    <View style={{ width: SIZE, height: SIZE + 22, alignSelf: 'center' }} accessibilityLabel="Lucky wheel">
      <View style={s.pointerWrap} pointerEvents="none">
        <Svg width={34} height={30} viewBox="0 0 34 30">
          <Path d="M3 3 H31 L17 27 Z" fill={L.yellow} stroke={L.line} strokeWidth={3} strokeLinejoin="round" />
        </Svg>
      </View>
      <Animated.View style={{ position: 'absolute', top: 22, width: SIZE, height: SIZE, transform: [{ rotate }] }}>
        <Svg width={SIZE} height={SIZE}>
          <Circle cx={CX} cy={CX} r={149} fill={L.line} />
          {segments}
        </Svg>
      </Animated.View>
      {Wheel3D && !failed3d && !lowData && !reduce ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Wheel3D size={SIZE} onFail={() => setFailed3d(true)} />
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={hubLabel}
        accessibilityState={{ disabled: !!hubDisabled }}
        disabled={hubDisabled}
        onPress={onPressHub}
        style={[s.hub, hubDisabled && { opacity: 0.85 }]}
      >
        <Text style={s.hubText}>{hubLabel}</Text>
      </Pressable>
    </View>
  )
})

const s = liveStyles(() =>
  StyleSheet.create({
  pointerWrap: { position: 'absolute', top: 0, left: CX - 17, zIndex: 3 },
  hub: { position: 'absolute', top: 22 + CX - 42, left: CX - 42, width: 84, height: 84, borderRadius: 42, backgroundColor: L.yellow, borderWidth: 3, borderColor: L.line, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  hubText: { fontFamily: F.display, fontSize: 15, color: L.ink, textAlign: 'center', textTransform: 'uppercase' },
}))
