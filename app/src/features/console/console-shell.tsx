/**
 * ConsoleShell (console-spec §1): ONE static <Svg> with every non-moving part of the
 * Press Deck — stage, halftone, bezel + magenta plate, deck card + ink plate, hatch,
 * dial wells + detent ticks, lever slot + marks, press well, engraved labels.
 *
 * This is the only file that holds shell ART. Moving parts (lever knob, dial rotors,
 * press bar) and the screen are RN views positioned from the same geometry, so a fuller
 * device body later only means swapping this component.
 */
import React from 'react'
import { StyleSheet } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Mask, Pattern, Rect, Stop, Text as SvgText } from 'react-native-svg'
import { DIAL_ANGLES, type ConsoleGeometry } from './console-geometry'

const INK = '#1a1a1a'
const MONO = 'monospace'

function ticks(cx: number, cy: number, dim?: number) {
  return DIAL_ANGLES.map((a, i) => {
    const r = ((a - 90) * Math.PI) / 180
    return (
      <Line
        key={a}
        x1={cx + 40 * Math.cos(r)}
        y1={cy + 40 * Math.sin(r)}
        x2={cx + 47 * Math.cos(r)}
        y2={cy + 47 * Math.sin(r)}
        stroke={INK}
        strokeOpacity={dim !== undefined && i > dim ? 0.3 : 1}
        strokeWidth={2.5}
        strokeLinecap="round"
      />
    )
  })
}

export const ConsoleShell = React.memo(function ConsoleShell({
  g,
  lowData,
  stakeMaxAllowed,
}: {
  g: ConsoleGeometry
  lowData?: boolean
  /** Highest allowed stake detent; ticks above it print at 30% (spec §4.1). */
  stakeMaxAllowed?: number
}) {
  const { W, H, bezel: b, screen: s, deck: d, mode: m, stake: k, lever: l, press: p } = g
  return (
    <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="ht" width={7} height={7} patternUnits="userSpaceOnUse">
          <Circle cx={3.5} cy={3.5} r={1.1} fill={INK} fillOpacity={0.16} />
        </Pattern>
        <LinearGradient id="fd" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0.35" stopColor="#fff" stopOpacity={0} />
          <Stop offset="1" stopColor="#fff" stopOpacity={1} />
        </LinearGradient>
        <Mask id="hm">
          <Rect width={W} height={H} fill="url(#fd)" />
        </Mask>
        <Pattern id="hatch" width={9} height={9} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <Rect width={2} height={9} fill={INK} fillOpacity={0.12} />
        </Pattern>
      </Defs>
      {/* stage */}
      <Rect width={W} height={H} fill="#8584bd" />
      {!lowData && <Rect width={W} height={H} fill="url(#ht)" mask="url(#hm)" />}
      {/* bezel + plate, printed screen window */}
      {!lowData && <Rect x={b.x + 4} y={b.y + 4} width={b.w} height={b.h} rx={b.r} fill="#ac4f98" />}
      <Rect x={b.x} y={b.y} width={b.w} height={b.h} rx={b.r} fill={INK} />
      <Rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} fill="#8584bd" />
      {/* deck card */}
      {!lowData && <Rect x={d.x + 4} y={d.y + 4} width={d.w} height={d.h} rx={d.r} fill={INK} />}
      <Rect x={d.x} y={d.y} width={d.w} height={d.h} rx={d.r} fill="#f9f5f2" stroke={INK} strokeWidth={2} />
      {!lowData && <Rect x={d.x} y={d.y} width={d.w} height={d.h} rx={d.r} fill="url(#hatch)" opacity={0.5} />}
      {/* dial wells */}
      {[m, k].map((c, i) => (
        <React.Fragment key={i}>
          <Circle cx={c.cx} cy={c.cy} r={c.rWell} fill="#ece6e0" stroke={INK} strokeWidth={2} />
          {ticks(c.cx, c.cy, i === 1 ? stakeMaxAllowed : undefined)}
          <SvgText x={c.cx} y={c.cy + c.rWell + 14} textAnchor="middle" fontFamily={MONO} fontWeight="700" fontSize={9} letterSpacing={0.7} fill={INK}>
            {i ? 'STAKE · PLAY' : 'MODE'}
          </SvgText>
        </React.Fragment>
      ))}
      {/* lever slot */}
      <Rect x={l.cx - 20} y={l.slotY} width={40} height={l.slotH} rx={20} fill={INK} />
      <Rect x={l.cx - 3} y={l.slotY + 10} width={6} height={l.slotH - 20} rx={3} fill="#3a3970" />
      {[l.up, l.mid, l.down].map((y) => (
        <React.Fragment key={y}>
          <Line x1={l.cx - 28} y1={y} x2={l.cx - 22} y2={y} stroke={INK} strokeWidth={2.5} />
          <Line x1={l.cx + 22} y1={y} x2={l.cx + 28} y2={y} stroke={INK} strokeWidth={2.5} />
        </React.Fragment>
      ))}
      <SvgText x={l.cx + 32} y={l.up + 3.5} fontFamily={MONO} fontWeight="700" fontSize={10} fill={INK}>
        ▲ UP
      </SvgText>
      <SvgText x={l.cx + 32} y={l.down + 3.5} fontFamily={MONO} fontWeight="700" fontSize={10} fill={INK}>
        ▼ DN
      </SvgText>
      {/* press well */}
      <Rect x={p.x - 3} y={p.y - 3} width={p.w + 6} height={p.h + 11} rx={29} fill={INK} fillOpacity={0.12} />
    </Svg>
  )
})
