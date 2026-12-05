/**
 * ConsoleShell: the static body of the neon handheld, drawn in code from the geometry. A translucent plastic shell
 * (frosted orange over a purple back, or smoked clear) with a circuit board showing through, an inner rim, four screws,
 * dark wells under every control and the notched black screen glass. Content and keys are RN views drawn over it.
 *
 * Low-data drops the circuit board, sheen and floor shadow.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg'
import { POP, POP_FONT, SHELL } from '../theme/pop-theme'
import type { ConsoleGeometry, Rect as R } from './console-geometry'

/** The screen outline: a rounded rectangle whose bottom-right corner is cut away around the red key. */
export function screenPath(g: ConsoleGeometry) {
  const { x, y, w, h, r } = g.screen
  const { x: nx, y: ny } = g.notch
  const right = x + w
  const bottom = y + h
  const k = r
  return [
    `M${x + r} ${y}`,
    `H${right - r}`,
    `Q${right} ${y} ${right} ${y + r}`,
    `V${ny - r}`,
    `Q${right} ${ny} ${right - r} ${ny}`,
    `H${nx + k}`,
    `Q${nx} ${ny} ${nx} ${ny + k}`,
    `V${bottom - r}`,
    `Q${nx} ${bottom} ${nx - r} ${bottom}`,
    `H${x + r}`,
    `Q${x} ${bottom} ${x} ${bottom - r}`,
    `V${y + r}`,
    `Q${x} ${y} ${x + r} ${y}`,
    'Z',
  ].join(' ')
}

/** Deterministic circuit board: the same traces every render (a tiny seeded generator, no Math.random). */
function circuit(g: ConsoleGeometry) {
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const top = g.bt + 6
  const height = g.bb - g.bt - 16
  const traces = Array.from({ length: 46 }, () => {
    const x = g.fx + 8 + rnd() * (g.fw - 70)
    const y = top + rnd() * height
    const a = 14 + rnd() * 40
    const b = 8 + rnd() * 24
    const down = rnd() > 0.5 ? 1 : -1
    return { d: `M${x.toFixed(1)} ${y.toFixed(1)} h${a.toFixed(1)} l${b.toFixed(1)} ${(b * down).toFixed(1)} h${(a / 2).toFixed(1)}`, ex: x + a * 1.5 + b, ey: y + b * down }
  })
  const chips = Array.from({ length: 22 }, () => ({
    x: g.fx + 8 + rnd() * (g.fw - 40),
    y: top + rnd() * height,
    w: 6 + rnd() * 18,
    h: 4 + rnd() * 10,
  }))
  return { traces, chips }
}

function Screw({ x, y }: { x: number; y: number }) {
  return (
    <G>
      <Circle cx={x} cy={y} r={7.5} fill="#000" fillOpacity={0.28} />
      <Circle cx={x} cy={y - 0.8} r={6.2} fill={SHELL.screw} />
      <Line x1={x - 3.2} y1={y - 0.8} x2={x + 3.2} y2={y - 0.8} stroke="#4a4d52" strokeWidth={1.8} strokeLinecap="round" />
      <Line x1={x} y1={y - 4} x2={x} y2={y + 2.4} stroke="#4a4d52" strokeWidth={1.8} strokeLinecap="round" />
    </G>
  )
}

/** A dark recess behind a control. */
function Well({ r, pad, rx }: { r: R; pad: number; rx: number }) {
  return <Rect x={r.x - pad} y={r.y - pad} width={r.w + 2 * pad} height={r.h + 2 * pad} rx={rx} fill="#000" fillOpacity={0.34} />
}

export const ConsoleShell = React.memo(function ConsoleShell({ g, lowData }: { g: ConsoleGeometry; lowData?: boolean }) {
  const rich = !lowData
  const { fx, fw, fr, bt, bb, rBody, up, down, act, wheelSlot, stakeWin } = g
  const bodyH = bb - bt - 6
  const board = circuit(g)
  const screen = screenPath(g)
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: SHELL.stage, overflow: 'hidden' }]}>
      <Svg width={g.W} height={g.H}>
        <Defs>
          <ClipPath id="shellClip">
            <Rect x={fx} y={bt} width={fw} height={bodyH} rx={rBody} />
          </ClipPath>
          <LinearGradient id="shellSheen" x1="0" y1="0" x2="1" y2="0.7">
            <Stop offset="0" stopColor="#fff" stopOpacity={0.34} />
            <Stop offset="0.28" stopColor="#fff" stopOpacity={0.04} />
            <Stop offset="0.72" stopColor="#000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000" stopOpacity={0.22} />
          </LinearGradient>
          <RadialGradient id="floor" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#2a1850" stopOpacity={0.35} />
            <Stop offset="1" stopColor="#2a1850" stopOpacity={0} />
          </RadialGradient>
        </Defs>

        {/* floor shadow, then the back of the case peeking out to the right and below */}
        {rich ? <Ellipse cx={g.W / 2} cy={bb} rx={g.W * 0.52} ry={20} fill="url(#floor)" /> : null}
        <Rect x={fx + 7} y={bt + 8} width={fw} height={bodyH} rx={rBody} fill={SHELL.back} />

        {/* translucent front shell: an opaque base colour, the board seen through it, then the tinted plastic */}
        <Rect x={fx} y={bt} width={fw} height={bodyH} rx={rBody} fill={SHELL.body} />
        {rich ? (
          <G clipPath="url(#shellClip)">
            <Rect x={fx} y={bt} width={fw} height={bodyH} fill="#1b130e" fillOpacity={0.55} />
            {board.traces.map((t, i) => (
              <G key={i}>
                <Path d={t.d} stroke={SHELL.pcb} strokeWidth={1.4} fill="none" strokeOpacity={0.75} />
                <Circle cx={t.ex} cy={t.ey} r={2.2} fill={SHELL.pcb} />
              </G>
            ))}
            {board.chips.map((c, i) => (
              <Rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} rx={1.5} fill={i % 3 ? '#0c0c0e' : SHELL.pcb} fillOpacity={0.75} />
            ))}
            <Rect x={fx} y={bt} width={fw} height={bodyH} fill={SHELL.body} fillOpacity={SHELL.bodyOpacity - 0.2} />
          </G>
        ) : null}
        {rich ? <Rect x={fx} y={bt} width={fw} height={bodyH} rx={rBody} fill="url(#shellSheen)" /> : null}

        {/* moulded rim: bright outer lip and a fainter inner one */}
        <Rect x={fx + 1} y={bt + 1} width={fw - 2} height={bodyH - 2} rx={rBody - 1} fill="none" stroke={SHELL.rim} strokeOpacity={0.9} strokeWidth={2} />
        <Rect x={fx + 7} y={bt + 7} width={fw - 14} height={bodyH - 14} rx={rBody - 7} fill="none" stroke={SHELL.rim} strokeOpacity={0.35} strokeWidth={1.2} />

        <Screw x={fx + 16} y={bt + 15} />
        <Screw x={fr - 16} y={bt + 15} />
        <Screw x={fx + 16} y={bb - 18} />
        <Screw x={fr - 16} y={bb - 18} />

        {/* engraved wordmark between the top screws */}
        <SvgText x={fx + fw / 2} y={bt + 18} textAnchor="middle" fontFamily={POP_FONT.display} fontSize={12} letterSpacing={4} fill={SHELL.caption} fillOpacity={0.85}>
          PORPS
        </SvgText>

        {/* screen glass with its dark gasket */}
        <Path d={screen} fill="none" stroke={SHELL.gasket} strokeWidth={11} strokeLinejoin="round" />
        <Path d={screen} fill={POP.ground} />
        <Path d={screen} fill="none" stroke="#000" strokeWidth={1.5} />

        {/* wells */}
        <Well r={up} pad={4} rx={19} />
        <Well r={down} pad={4} rx={19} />
        <Well r={act} pad={5} rx={20} />
        <Well r={wheelSlot} pad={0} rx={14} />
        <Rect x={wheelSlot.x} y={wheelSlot.y} width={wheelSlot.w} height={wheelSlot.h} rx={14} fill="#000" fillOpacity={0.3} />
        <Well r={stakeWin} pad={3} rx={11} />
      </Svg>
    </View>
  )
})
