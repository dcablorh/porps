/**
 * The neon deck controls, after the translucent-handheld reference:
 *  - CallKey ×2: square lit green keys (▲ up / ▼ down, or the mode's own words).
 *  - ActionKey: the big red keycap (bet / connect / spin / launch), label + optional pill.
 *  - StakeWheel: the ribbed yellow wheel; roll it up for more, down for less, with a detent click per step.
 *  - StakeWindow: the little dark counter showing the stake.
 *  - PillKey: the white MENU / HOME pills.
 * Every key sinks onto a hard edge and has paired press / release haptics. Gesture and bet logic stay in the screens.
 */
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Defs, Line, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg'
import { hGrab, hHeavy, hPressDown, hPressUp, hRigid, hRoundDown, hRoundUp, hStakeDetent, hWarn } from '../porps/modes/haptic'
import { dialRate, sfx, type SfxCue } from '../porps/modes/sfx'
import { POP, POP_FONT, SHELL } from '../theme/pop-theme'
import type { Rect as R } from './console-geometry'
import type { DialItem } from './console-modes'
import { useReduceMotion } from './motion'

const SINK = { damping: 15, stiffness: 900, mass: 0.4 }
const RISE = { damping: 12, stiffness: 700, mass: 0.4 }

function useSink(depth: number, instant: boolean) {
  const [p] = useState(() => new Animated.Value(0))
  const to = (v: number) => {
    if (instant) p.setValue(v)
    else Animated.spring(p, { toValue: v, ...(v ? SINK : RISE), useNativeDriver: true }).start()
  }
  const style = { transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [0, depth - 1] }) }] }
  return { style, down: () => to(1), up: () => to(0) }
}

interface KeyBase {
  rect: R
  depth: number
  a11y: string
  testID?: string
  disabled?: boolean
  lowData?: boolean
  onHold?: () => void
}

interface Feel {
  down: () => void
  up: () => void
  cue: SfxCue
}

function useKey(k: KeyBase & { onPress?: () => void; instant?: boolean }, feel: Feel) {
  const reduce = useReduceMotion()
  const sink = useSink(k.depth, !!k.lowData || reduce)
  return {
    cap: sink.style,
    props: {
      hitSlop: 5,
      delayLongPress: 500,
      testID: k.testID,
      accessibilityRole: 'button' as const,
      accessibilityLabel: k.a11y,
      accessibilityState: { disabled: !!k.disabled },
      onPressIn: () => {
        sink.down()
        if (k.disabled) {
          sfx('key-locked-thud')
          return hWarn()
        }
        feel.down()
        sfx(feel.cue)
        if (k.instant) k.onPress?.()
      },
      onPressOut: () => {
        sink.up()
        if (!k.disabled) {
          feel.up()
          sfx('key-thock-up')
        }
      },
      onPress: k.disabled || k.instant ? undefined : k.onPress,
      onLongPress: k.onHold,
    },
  }
}

/* ------------------------------------------------------------------ call keys */

export interface CallKeyProps extends KeyBase {
  dir: 'up' | 'down'
  label: string
  /** latched side (Up/Down, Moonshot) */
  selected?: boolean
  /** another side is latched: dim this one so the choice is unmistakable */
  muted?: boolean
  instant?: boolean
  onPress: () => void
}

/** Square lit key in a dark bezel. The word and arrow carry the meaning; light intensity shows the latched side. */
export function CallKey(props: CallKeyProps) {
  const { rect: r, depth, dir, label, selected, muted, disabled, lowData } = props
  const { cap, props: pp } = useKey(props, { down: hHeavy, up: hPressUp, cue: dir === 'up' ? 'lever-clack-up' : 'lever-clack-down' })
  const off = !!disabled
  // Light flat system: UP is Highlighter Yellow, DOWN is Annotation Red, nothing else in those slots.
  const isUp = dir === 'up'
  const onFace = isUp ? '#e6e51e' : '#f34646'
  const mutedFace = isUp ? '#f0efa6' : '#f9b6b6'
  const face = off ? '#eceff2' : muted ? mutedFace : onFace
  const inner = 7
  const gid = `ck-${dir}`
  const ink = off ? '#989ea4' : isUp ? '#000000' : '#ffffff'
  return (
    <Pressable {...pp} accessibilityState={{ disabled: off, selected: !!selected }} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h }}>
      {selected && !lowData ? <View pointerEvents="none" style={[st.halo, { borderRadius: 18 }]} /> : null}
      <View style={[st.bezel, { borderRadius: 16 }]} />
      <Animated.View style={[{ position: 'absolute', left: inner, right: inner, top: inner - 2, bottom: inner + depth - 2 }, cap]}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id={gid} cx="0.5" cy="0.42" r="0.7">
              <Stop offset="0" stopColor="#ffffff" stopOpacity={off ? 0 : muted ? 0.18 : 0.3} />
              <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" rx={10} fill={face} />
          {!lowData ? <Rect x="0" y="0" width="100%" height="100%" rx={10} fill={`url(#${gid})`} /> : null}
          {selected ? <Rect x="1.5" y="1.5" width={r.w - 2 * inner - 3} height={r.h - 2 * inner - depth - 3} rx={9} fill="none" stroke="#ffffff" strokeWidth={2.5} /> : null}
        </Svg>
        <View pointerEvents="none" style={st.center}>
          <Text style={[st.callArrow, { color: ink }]}>{dir === 'up' ? '▲' : '▼'}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[st.callLabel, { color: ink }]}>
            {label}
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  )
}

/* ----------------------------------------------------------------- action key */

export interface ActionKeyProps extends KeyBase {
  label: string
  pill?: string
  busy?: boolean
  instant?: boolean
  onPress?: () => void
}

/** The big red keycap. Long labels wrap to two or three lines and shrink to fit. */
export function ActionKey(props: ActionKeyProps) {
  const { rect: r, depth, label, pill, busy, lowData } = props
  const off = !!props.disabled || !!busy
  const { cap, props: pp } = useKey({ ...props, disabled: off }, { down: hPressDown, up: hPressUp, cue: 'key-thock-down' })
  const top = off ? '#eceff2' : '#e6e51e'
  const side = off ? '#d7dbdf' : '#b8b71a'
  const longest = Math.max(...label.split(' ').map((w) => w.length), 1)
  const size = Math.max(12, Math.min(20, Math.floor((r.w - 18) / (longest * 0.66))))
  return (
    <Pressable {...pp} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h }}>
      <View style={[st.abs0, { top: depth, borderRadius: 16, backgroundColor: side }]} />
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: r.h - depth }, cap]}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="ak" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#fff" stopOpacity={0.28} />
              <Stop offset="0.45" stopColor="#fff" stopOpacity={0.02} />
              <Stop offset="1" stopColor="#000" stopOpacity={0.16} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" rx={15} fill={top} />
          {!lowData ? <Rect x="0" y="0" width="100%" height="100%" rx={15} fill="url(#ak)" /> : null}
          {!lowData ? <Rect x={6} y={5} width={r.w - 12} height={r.h - depth - 11} rx={11} fill="none" stroke="#ffffff" strokeOpacity={0.18} strokeWidth={1.5} /> : null}
        </Svg>
        <View pointerEvents="none" style={[st.center, { paddingHorizontal: 8 }]}>
          {busy ? <ActivityIndicator size="small" color="#ffffff" /> : null}
          <Text numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.65} style={[st.actLabel, { fontSize: size, lineHeight: size * 1.08, color: off ? '#989ea4' : '#000000' }]}>
            {label}
          </Text>
          {pill ? (
            <View style={st.actPill}>
              <Text numberOfLines={1} style={st.actPillText}>
                {pill}
              </Text>
            </View>
          ) : null}
        </View>
      </Animated.View>
    </Pressable>
  )
}

/* ---------------------------------------------------------------- stake wheel */

const STEP = 22
const RIB_GAP = 17

export interface StakeWheelProps<T> {
  rect: R
  items: DialItem<T>[]
  index: number
  onIndex: (i: number) => void
  disabled?: boolean
  off?: boolean
  lowData?: boolean
  isAllowed?: (i: number) => boolean
  onHold?: () => void
}

/**
 * Ribbed thumb wheel. Drag up to raise the stake and down to lower it (22dp per step), or tap the top / bottom half.
 * The ribs roll with every step; end stops and refused values bump with a warning.
 */
export function StakeWheel<T>(props: StakeWheelProps<T>) {
  const { rect: r, items, index, disabled, off, lowData } = props
  const reduce = useReduceMotion()
  const instant = !!lowData || reduce
  const [roll] = useState(() => new Animated.Value(0))
  const [bumpV] = useState(() => new Animated.Value(0))
  const p = useRef(props)
  const cur = useRef(index)
  const start = useRef(index)
  const moved = useRef(false)
  const quiet = useRef(instant)
  useEffect(() => {
    p.current = props
    quiet.current = instant
  })
  useEffect(() => {
    cur.current = index
  }, [index])

  const spin = (dir: number) => {
    if (quiet.current) return
    roll.setValue(0)
    Animated.timing(roll, { toValue: dir, duration: 120, useNativeDriver: true }).start()
  }
  const bump = (dir: number) => {
    if (quiet.current) return
    Animated.sequence([
      Animated.timing(bumpV, { toValue: -dir * 4, duration: 60, useNativeDriver: true }),
      Animated.spring(bumpV, { toValue: 0, damping: 10, stiffness: 400, useNativeDriver: true }),
    ]).start()
  }
  const go = (raw: number) => {
    const i = Math.min(items.length - 1, Math.max(0, raw))
    if (i === cur.current) {
      if (raw !== i) {
        hRigid()
        sfx('knob-end-bump')
        bump(Math.sign(raw - i))
      }
      return
    }
    if (p.current.isAllowed && !p.current.isAllowed(i)) {
      hWarn()
      sfx('knob-locked')
      bump(Math.sign(i - cur.current))
      return
    }
    spin(Math.sign(i - cur.current))
    cur.current = i
    hStakeDetent(i)
    sfx('dial-tick', dialRate(i))
    p.current.onIndex(i)
  }

  // eslint-disable-next-line react-hooks/refs -- gesture callbacks read refs only while the user is touching, never during render
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        moved.current = false
        start.current = cur.current
        if (p.current.disabled) {
          hWarn()
          sfx('knob-locked')
          bump(1)
        } else hGrab()
      },
      onPanResponderMove: (_, g) => {
        if (Math.abs(g.dy) >= 6) moved.current = true
        if (p.current.disabled) return
        go(start.current + Math.round(-g.dy / STEP))
      },
      onPanResponderRelease: (e, g) => {
        if (p.current.disabled) return
        if (!moved.current && Math.abs(g.dy) < 6) go(cur.current + (e.nativeEvent.locationY < p.current.rect.h / 2 ? 1 : -1))
      },
    }),
  )

  const ribs = Math.ceil(r.h / RIB_GAP) + 3
  const face = off ? '#eceff2' : '#ffffff'
  const side = off ? '#d7dbdf' : '#e6e6e6'
  const translate = Animated.add(roll.interpolate({ inputRange: [-1, 0, 1], outputRange: [RIB_GAP, 0, -RIB_GAP] }), bumpV)
  return (
    <Pressable onLongPress={props.onHold} delayLongPress={500} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h }}>
      <View
        {...pan.panHandlers}
        testID="console-stake-wheel"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Stake wheel"
        accessibilityState={{ disabled: !!disabled }}
        accessibilityValue={{ text: off ? 'Off' : (items[index]?.label ?? '') }}
        accessibilityActions={[
          { name: 'increment', label: 'More' },
          { name: 'decrement', label: 'Less' },
        ]}
        onAccessibilityAction={(e) => {
          if (disabled) return hWarn()
          go(cur.current + (e.nativeEvent.actionName === 'increment' ? 1 : -1))
        }}
        style={{ flex: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: face, opacity: disabled && !off ? 0.6 : 1 }}
      >
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: -RIB_GAP, transform: [{ translateY: translate }] }}>
          {Array.from({ length: ribs }, (_, i) => (
            <View key={i} style={{ height: RIB_GAP }}>
              <View style={{ height: 6, backgroundColor: side, marginTop: 5, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 }} />
              <View style={{ height: 2, backgroundColor: '#fff3b0', opacity: 0.85 }} />
            </View>
          ))}
        </Animated.View>
        {/* cylinder shading: darker at the top and bottom where the wheel turns away */}
        <Svg pointerEvents="none" width={r.w} height={r.h} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="wh" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000" stopOpacity={0.6} />
              <Stop offset="0.28" stopColor="#000" stopOpacity={0} />
              <Stop offset="0.72" stopColor="#000" stopOpacity={0} />
              <Stop offset="1" stopColor="#000" stopOpacity={0.65} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={r.w} height={r.h} fill="url(#wh)" />
          <Line x1={r.w - 7} y1={0} x2={r.w - 7} y2={r.h} stroke={side} strokeWidth={3} />
        </Svg>
      </View>
    </Pressable>
  )
}

/** The little counter window by the wheel: the previous step faint above, the stake large. */
export function StakeWindow({ rect: r, value, prev, off }: { rect: R; value: string; prev?: string; off?: boolean }) {
  return (
    <View pointerEvents="none" accessibilityLabel={off ? 'No stake' : `Stake ${value} play`} style={[st.window, { left: r.x, top: r.y, width: r.w, height: r.h }]}>
      <Text style={st.windowPrev}>{off ? ' ' : (prev ?? ' ')}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[st.windowValue, off ? { color: '#989ea4' } : null]}>
        {off ? '—' : value}
      </Text>
    </View>
  )
}

/* ------------------------------------------------------------------ pill keys */

export interface PillKeyProps extends KeyBase {
  label: string
  active?: boolean
  onPress: () => void
}

/** White rubber pill with its word printed on the shell underneath. */
export function PillKey(props: PillKeyProps) {
  const { rect: r, depth, label, active, lowData } = props
  const { cap, props: pp } = useKey(props, { down: hRoundDown, up: hRoundUp, cue: 'key-tick-down' })
  const d = Math.min(depth, 4)
  return (
    <>
      <Pressable {...pp} hitSlop={{ top: 12, bottom: 20, left: 4, right: 4 }} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h }}>
        <View style={[st.abs0, { top: d, borderRadius: r.h, backgroundColor: SHELL.pillEdge }]} />
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: r.h - d, borderRadius: r.h, backgroundColor: active ? '#e6e51e' : SHELL.pill }, cap]}>
          {!lowData ? <View style={{ position: 'absolute', left: 10, right: 10, top: 3, height: 3, borderRadius: 2, backgroundColor: active ? '#7700ff' : '#ffffff' }} /> : null}
        </Animated.View>
      </Pressable>
      <Text pointerEvents="none" style={[st.pillCaption, { left: r.x - 6, top: r.y + r.h + 4, width: r.w + 12, color: '#232629' }]}>
        {label}
      </Text>
    </>
  )
}

const st = StyleSheet.create({
  abs0: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  bezel: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#ffffff', borderWidth: 2, borderColor: '#e6e6e6' },
  halo: { position: 'absolute', left: 2, right: 2, top: 2, bottom: 2, backgroundColor: '#ffffff', borderWidth: 2.5, borderColor: '#7700ff' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  callArrow: { fontSize: 20, lineHeight: 24 },
  callLabel: { fontFamily: POP_FONT.display, fontSize: 14, letterSpacing: 1.2, paddingHorizontal: 4 },
  actLabel: { fontFamily: POP_FONT.display, letterSpacing: 0.6, textAlign: 'center', textTransform: 'uppercase' },
  actPill: { marginTop: 3, borderRadius: 100, backgroundColor: '#000000', paddingHorizontal: 8, paddingVertical: 1, maxWidth: '100%' },
  actPillText: { fontFamily: POP_FONT.label, fontSize: 9.5, letterSpacing: 0.6, color: '#ffffff', textTransform: 'uppercase' },
  window: { position: 'absolute', borderRadius: 12, backgroundColor: POP.ground, borderWidth: 2.5, borderColor: '#e6e6e6', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  windowPrev: { fontFamily: POP_FONT.body, fontSize: 9, lineHeight: 10, color: '#989ea4' },
  windowValue: { fontFamily: POP_FONT.display, fontSize: 20, lineHeight: 22, color: '#000000' },
  pillCaption: { position: 'absolute', textAlign: 'center', fontFamily: POP_FONT.label, fontSize: 11, letterSpacing: 1 },
})
