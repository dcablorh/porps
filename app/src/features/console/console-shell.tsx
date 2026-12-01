/**
 * ConsoleShell: the static body of the handheld, drawn in code from the geometry so it fits any window without
 * stretching. Pop Trade look (DESIGN.md): a white plastic body with a 2px outline and a hard near-black edge (no soft
 * shadow, no gradients), rainbow sticker tabs poking out of the edges, a flat pink thumb dial, outlined lavender wells
 * under every moving part, chunky uppercase Nunito legends and a rainbow strip along the bottom edge.
 * Moving parts (knobs, lever, keys) and the screen are RN views drawn over it.
 *
 * Low-data keeps the body, wells and legends and drops the stickers, tabs and strip.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle, ClipPath, Defs, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg'
import { POP, POP_FONT } from '../theme/pop-theme'
import type { ConsoleGeometry } from './console-geometry'
import { DIAL_ANGLES } from './console-geometry'

const MODE_LABELS = ['U/D', 'RNG', 'LKY', 'MOON', 'ARC']
const STAKE_LABELS = ['10', '25', '50', '100', '250']
const rad = (deg: number) => (deg * Math.PI) / 180
const O = 2 // outline width
const EDGE = 5 // hard bottom edge of the body

function Well({ cx, cy, labels, title }: { cx: number; cy: number; labels: string[]; title: string }) {
  return (
    <G>
      <Circle cx={cx} cy={cy} r={50} fill={POP.surfaceTint} stroke={POP.outline} strokeWidth={O} />
      {DIAL_ANGLES.map((a, i) => {
        const s = Math.sin(rad(a))
        const c = Math.cos(rad(a))
        return (
          <G key={a}>
            <Line x1={cx + 42 * s} y1={cy - 42 * c} x2={cx + 48 * s} y2={cy - 48 * c} stroke={POP.outline} strokeWidth={2.5} strokeLinecap="round" />
            <SvgText x={cx + 61 * s} y={cy - 61 * c + 3.5} textAnchor="middle" fontFamily={POP_FONT.label} fontSize={9} fill={POP.inkMuted}>
              {labels[i]}
            </SvgText>
          </G>
        )
      })}
      <SvgText x={cx} y={cy + 69} textAnchor="middle" fontFamily={POP_FONT.label} fontSize={10} letterSpacing={0.6} fill={POP.ink}>
        {title}
      </SvgText>
    </G>
  )
}

/** A small outlined pill legend (▲ UP on lime, ▼ DN on ember): meaning by arrow + word + colour, never colour alone. */
function Legend({ x, y, text, fill }: { x: number; y: number; text: string; fill: string }) {
  const w = text.length * 6.6 + 14
  return (
    <G>
      <Rect x={x} y={y - 9} width={w} height={18} rx={9} fill={fill} stroke={POP.outline} strokeWidth={O} />
      <SvgText x={x + w / 2} y={y + 3.5} textAnchor="middle" fontFamily={POP_FONT.label} fontSize={9.5} fill={POP.onBright}>
        {text}
      </SvgText>
    </G>
  )
}

/** Four-point sparkle sticker. */
const sparkle = (cx: number, cy: number, r: number) =>
  `M${cx} ${cy - r} Q${cx + r * 0.18} ${cy - r * 0.18} ${cx + r} ${cy} Q${cx + r * 0.18} ${cy + r * 0.18} ${cx} ${cy + r} Q${cx - r * 0.18} ${cy + r * 0.18} ${cx - r} ${cy} Q${cx - r * 0.18} ${cy - r * 0.18} ${cx} ${cy - r}Z`

export const ConsoleShell = React.memo(function ConsoleShell({ g, lowData }: { g: ConsoleGeometry; lowData?: boolean }) {
  const rich = !lowData
  const { fx, fw, fr, bt, bb, rBody, bezel, lever, press, menuKey, soundKey } = g
  const bodyH = bb - bt - EDGE
  const RAINBOW = [POP.sunburst, POP.mint, POP.sky, POP.pink]
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: POP.ground, overflow: 'hidden' }]}>
      <Svg width={g.W} height={g.H}>
        <Defs>
          <ClipPath id="bodyClip">
            <Rect x={fx} y={bt} width={fw} height={bodyH} rx={rBody} />
          </ClipPath>
        </Defs>

        {/* sticker tabs behind the body (outlined, flat) */}
        {rich ? (
          <>
            <Rect x={fx + fw * 0.62} y={bt - 11} width={46} height={24} rx={8} fill={POP.sunburst} stroke={POP.outline} strokeWidth={O} />
            <Rect x={fr - 10} y={bt + 96} width={16} height={60} rx={8} fill={POP.sky} stroke={POP.outline} strokeWidth={O} />
            <Rect x={fr - 10} y={bt + 170} width={16} height={40} rx={8} fill={POP.ember} stroke={POP.outline} strokeWidth={O} />
          </>
        ) : null}

        {/* hard press edge, then the body face with its outline */}
        <Rect x={fx} y={bt + EDGE} width={fw} height={bodyH} rx={rBody} fill={POP.press} />
        <Rect x={fx} y={bt} width={fw} height={bodyH} rx={rBody} fill={POP.surface} />
        {/* rainbow strip along the bottom edge of the face */}
        {rich ? (
          <G clipPath="url(#bodyClip)">
            {RAINBOW.map((c, i) => (
              <Rect key={c} x={fx + (fw / RAINBOW.length) * i} y={bt + bodyH - 12} width={fw / RAINBOW.length + 0.5} height={12} fill={c} />
            ))}
            <Line x1={fx} x2={fr} y1={bt + bodyH - 12} y2={bt + bodyH - 12} stroke={POP.outline} strokeWidth={O} />
          </G>
        ) : null}
        <Rect x={fx + O / 2} y={bt + O / 2} width={fw - O} height={bodyH - O} rx={rBody - 1} fill="none" stroke={POP.outline} strokeWidth={O} />

        {/* the thumb dial overlapping the left edge: a flat pink sticker with an inner ring */}
        {rich ? (
          <G>
            <Circle cx={fx + 1} cy={g.deckY + 12} r={15} fill={POP.press} />
            <Circle cx={fx} cy={g.deckY + 9} r={15} fill={POP.pink} stroke={POP.outline} strokeWidth={O} />
            <Circle cx={fx} cy={g.deckY + 9} r={9} fill="none" stroke={POP.outline} strokeWidth={1.5} strokeOpacity={0.5} />
          </G>
        ) : null}

        {/* top strip: power LED, wordmark, speaker grille */}
        <Circle cx={fx + 27} cy={bt + 12} r={4.5} fill={POP.lime} stroke={POP.outline} strokeWidth={1.5} />
        <SvgText x={fx + 37} y={bt + 16.5} fontFamily={POP_FONT.display} fontSize={12} letterSpacing={0.6} fill={POP.ink}>
          SOLGO
        </SvgText>
        {Array.from({ length: 2 }, (_, r) =>
          Array.from({ length: 9 }, (_, c) => <Circle key={`${r}-${c}`} cx={fr - 108 + c * 9 + r * 4.5} cy={bt + 9 + r * 7} r={1.8} fill={POP.ink} />),
        )}

        {/* screws */}
        {[
          [fx + 12, bt + 12],
          [fr - 13, bt + 12],
          [fx + 13, bb - EDGE - 20],
          [fr - 14, bb - EDGE - 20],
        ].map(([x, y]) => (
          <G key={`${x}-${y}`}>
            <Circle cx={x} cy={y} r={4} fill={POP.surface} stroke={POP.outline} strokeWidth={1.5} />
            <Line x1={x - 2} y1={y} x2={x + 2} y2={y} stroke={POP.outline} strokeWidth={1.5} strokeLinecap="round" />
          </G>
        ))}

        {/* screen frame: a hard edge under the screen, which draws its own ground + outline */}
        <Rect x={bezel.x + 2} y={bezel.y + 4} width={bezel.w - 4} height={bezel.h - 4} rx={18} fill={POP.press} />

        {/* knob wells */}
        <Well cx={g.mode.cx} cy={g.mode.cy} labels={MODE_LABELS} title="MODE" />
        <Well cx={g.stake.cx} cy={g.stake.cy} labels={STAKE_LABELS} title="STAKE" />

        {/* lever slot: an outlined lavender track with a dark groove */}
        <Rect x={lever.cx - lever.slotW / 2 - 4} y={lever.slotY - 4} width={lever.slotW + 8} height={lever.slotH + 8} rx={(lever.slotW + 8) / 2} fill={POP.surfaceTint} stroke={POP.outline} strokeWidth={O} />
        <Rect x={lever.cx - 4} y={lever.slotY + 12} width={8} height={lever.slotH - 24} rx={4} fill={POP.press} />
        {[lever.up, lever.mid, lever.down].map((y) => (
          <Line key={y} x1={lever.cx - 38} y1={y} x2={lever.cx - 30} y2={y} stroke={POP.outline} strokeWidth={2.5} strokeLinecap="round" />
        ))}
        <Legend x={lever.cx + 28} y={lever.up} text="▲ UP" fill={POP.lime} />
        <Legend x={lever.cx + 28} y={lever.down} text="▼ DN" fill={POP.ember} />

        {/* key wells */}
        <Rect x={press.x - 6} y={press.y - 5} width={press.w + 12} height={press.h + press.depth + 10} rx={(press.h + 10) / 2} fill={POP.surfaceTint} stroke={POP.outline} strokeWidth={O} />
        <Circle cx={menuKey.cx} cy={menuKey.cy + menuKey.depth / 2} r={menuKey.r + 7} fill={POP.surfaceTint} stroke={POP.outline} strokeWidth={O} />
        <Circle cx={soundKey.cx} cy={soundKey.cy + soundKey.depth / 2} r={soundKey.r + 7} fill={POP.surfaceTint} stroke={POP.outline} strokeWidth={O} />

        {/* a couple of sticker sparkles, slightly rotated, as decoration */}
        {rich ? (
          <>
            <Path d={sparkle(fx + fw * 0.36, g.deckY + 9, 7)} fill={POP.sunburst} stroke={POP.outline} strokeWidth={1.5} transform={`rotate(6 ${fx + fw * 0.36} ${g.deckY + 9})`} />
            <Path d={sparkle(fx + fw * 0.64, g.deckY + 11, 5)} fill={POP.pink} stroke={POP.outline} strokeWidth={1.5} transform={`rotate(-6 ${fx + fw * 0.64} ${g.deckY + 11})`} />
          </>
        ) : null}
      </Svg>
    </View>
  )
})
