/**
 * ConsoleShell: the static body of the handheld, drawn in code from the geometry so it fits any window
 * without stretching. "Studio" look: soft white plastic, no ink outlines, a visible side for thickness,
 * a layered soft shadow, colour tabs poking out of the edges, recessed wells under every moving part.
 * Moving parts (knobs, lever, keys) and the screen are RN views drawn over it.
 *
 * Low-data drops the shadow layers, gradients and tabs, keeping only flat shapes and the labels.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg'
import type { ConsoleGeometry } from './console-geometry'
import { DIAL_ANGLES } from './console-geometry'
import { P } from './console-theme'

const MODE_LABELS = ['U/D', 'RNG', 'LKY', 'MOON', 'ARC']
const STAKE_LABELS = ['10', '25', '50', '100', '250']
/** Bottom-edge colour strip (yellow · mint · cyan · lavender). */
const RAINBOW = [P.sunflower, P.mint, P.cyan, P.lavender]
const rad = (deg: number) => (deg * Math.PI) / 180

function Well({ cx, cy, labels, title, rich }: { cx: number; cy: number; labels: string[]; title: string; rich: boolean }) {
  return (
    <G>
      <Circle cx={cx} cy={cy} r={50} fill={rich ? 'url(#well)' : P.well} />
      {DIAL_ANGLES.map((a, i) => {
        const s = Math.sin(rad(a))
        const c = Math.cos(rad(a))
        return (
          <G key={a}>
            <Line x1={cx + 43 * s} y1={cy - 43 * c} x2={cx + 48 * s} y2={cy - 48 * c} stroke={P.label} strokeWidth={2} strokeLinecap="round" />
            <SvgText x={cx + 60 * s} y={cy - 60 * c + 3} textAnchor="middle" fontFamily="monospace" fontWeight="700" fontSize={8} fill={P.label}>
              {labels[i]}
            </SvgText>
          </G>
        )
      })}
      <SvgText x={cx} y={cy + 68} textAnchor="middle" fontFamily="monospace" fontWeight="700" fontSize={8} letterSpacing={1.5} fill={P.label}>
        {title}
      </SvgText>
    </G>
  )
}

export const ConsoleShell = React.memo(function ConsoleShell({ g, lowData }: { g: ConsoleGeometry; lowData?: boolean }) {
  const rich = !lowData
  const { fx, fw, fr, bt, bb, rBody, bezel, lever, press, menuKey, soundKey } = g
  const bodyH = bb - bt
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: P.stage, overflow: 'hidden' }]}>
      <Svg width={g.W} height={g.H}>
        <Defs>
          <LinearGradient id="face" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#fbfbf9" />
            <Stop offset="1" stopColor={P.body} />
          </LinearGradient>
          <LinearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#fff" stopOpacity={0.7} />
            <Stop offset="0.3" stopColor="#fff" stopOpacity={0} />
          </LinearGradient>
          <ClipPath id="edgeClip">
            <Rect x={fx} y={bt + 4} width={fw} height={bodyH} rx={rBody} />
          </ClipPath>
          <LinearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={P.pinkA} />
            <Stop offset="1" stopColor={P.pinkB} />
          </LinearGradient>
          <RadialGradient id="well" cx="0.5" cy="0.45" r="0.55">
            <Stop offset="0.78" stopColor={P.well} />
            <Stop offset="1" stopColor={P.bodyEdge} />
          </RadialGradient>
          <LinearGradient id="slot" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0d0d0f" />
            <Stop offset="1" stopColor={P.slot} />
          </LinearGradient>
        </Defs>

        {/* colour tabs behind the body */}
        {rich ? (
          <>
            <Rect x={fx + fw * 0.64} y={bt - 9} width={42} height={20} rx={5} fill={P.sunflower} />
            <Rect x={fx + fw * 0.64 + 6} y={bt - 5} width={30} height={3} rx={1.5} fill={P.sunflowerSide} opacity={0.5} />
            <Rect x={fr - 8} y={bt + 96} width={14} height={60} rx={5} fill={P.cobalt} />
            <Rect x={fr - 8} y={bt + 172} width={14} height={40} rx={5} fill={P.red} />
          </>
        ) : null}

        {/* soft layered shadow, then the side (thickness), then the face */}
        {rich
          ? [18, 12, 7].map((o, i) => <Rect key={o} x={fx + o * 0.4} y={bt + o} width={fw} height={bodyH} rx={rBody} fill="#3a2f5c" opacity={0.06 + i * 0.03} />)
          : null}
        <Rect x={fx} y={bt + 5} width={fw} height={bodyH} rx={rBody} fill={P.bodyShade} />
        <Rect x={fx} y={bt + 2} width={fw} height={bodyH} rx={rBody} fill={P.bodyEdge} />
        {/* rainbow strip on the bottom edge: four colour blocks on the body's thickness, clipped to its shape */}
        {rich ? (
          <G clipPath="url(#edgeClip)">
            {RAINBOW.map((c, i) => (
              <Rect key={c} x={fx + (fw / RAINBOW.length) * i} y={bb - rBody} width={fw / RAINBOW.length + 0.5} height={rBody + 6} fill={c} />
            ))}
          </G>
        ) : null}
        <Rect x={fx} y={bt} width={fw} height={bodyH - 2} rx={rBody} fill={rich ? 'url(#face)' : P.body} />
        {rich ? <Rect x={fx} y={bt} width={fw} height={bodyH - 2} rx={rBody} fill="url(#sheen)" /> : null}

        {/* the one gradient accent: a pink→magenta thumb dial overlapping the left edge, with a ridged rim */}
        {rich ? (
          <G>
            <Circle cx={fx + 1} cy={g.deckY + 12} r={15} fill="#3a2f5c" opacity={0.18} />
            <Circle cx={fx} cy={g.deckY + 9} r={15} fill="url(#accent)" />
            {Array.from({ length: 12 }, (_, i) => {
              const a = rad(i * 30)
              return <Line key={i} x1={fx + 11 * Math.sin(a)} y1={g.deckY + 9 - 11 * Math.cos(a)} x2={fx + 14 * Math.sin(a)} y2={g.deckY + 9 - 14 * Math.cos(a)} stroke="#fff" strokeOpacity={0.35} strokeWidth={1.2} />
            })}
            <Circle cx={fx - 4} cy={g.deckY + 4} r={4} fill="#fff" opacity={0.3} />
          </G>
        ) : null}

        {/* top strip: power LED, wordmark, speaker grille */}
        <Circle cx={fx + 26} cy={bt + 11} r={3} fill={P.cyan} />
        <SvgText x={fx + 36} y={bt + 15} fontFamily="sans-serif" fontWeight="900" fontSize={11} letterSpacing={1.6} fill={P.label}>
          SOLGO
        </SvgText>
        {Array.from({ length: 2 }, (_, r) =>
          Array.from({ length: 10 }, (_, c) => <Circle key={`${r}-${c}`} cx={fr - 116 + c * 8 + r * 4} cy={bt + 8 + r * 6} r={1.4} fill={P.bodyShade} />),
        )}

        {/* screws */}
        {[
          [fx + 12, bt + 11],
          [fr - 14, bt + 11],
          [fx + 12, bb - 12],
          [fr - 14, bb - 12],
        ].map(([x, y]) => (
          <G key={`${x}-${y}`}>
            <Circle cx={x} cy={y} r={4} fill={P.screw} />
            <Line x1={x - 2.2} y1={y} x2={x + 2.2} y2={y} stroke={P.bodyEdge} strokeWidth={1} />
          </G>
        ))}

        {/* screen bezel */}
        <Rect x={bezel.x} y={bezel.y + 2} width={bezel.w} height={bezel.h} rx={bezel.r} fill={P.bodyEdge} />
        <Rect x={bezel.x} y={bezel.y} width={bezel.w} height={bezel.h} rx={bezel.r} fill={P.bezel} />

        {/* knob wells */}
        <Well cx={g.mode.cx} cy={g.mode.cy} labels={MODE_LABELS} title="MODE" rich={rich} />
        <Well cx={g.stake.cx} cy={g.stake.cy} labels={STAKE_LABELS} title="STAKE" rich={rich} />

        {/* lever slot */}
        <Rect x={lever.cx - 24} y={lever.slotY - 6} width={48} height={lever.slotH + 12} rx={24} fill={P.well} />
        <Rect x={lever.cx - lever.slotW / 2} y={lever.slotY} width={lever.slotW} height={lever.slotH} rx={lever.slotW / 2} fill={rich ? 'url(#slot)' : P.slot} />
        <Rect x={lever.cx - 3} y={lever.slotY + 14} width={6} height={lever.slotH - 28} rx={3} fill="#000" opacity={0.55} />
        {[lever.up, lever.mid, lever.down].map((y) => (
          <Line key={y} x1={lever.cx - 34} y1={y} x2={lever.cx - 28} y2={y} stroke={P.label} strokeWidth={2} strokeLinecap="round" />
        ))}
        <SvgText x={lever.cx + 30} y={lever.up + 3} fontFamily="monospace" fontWeight="700" fontSize={8} fill={P.label}>
          ▲ UP
        </SvgText>
        <SvgText x={lever.cx + 30} y={lever.down + 3} fontFamily="monospace" fontWeight="700" fontSize={8} fill={P.label}>
          ▼ DN
        </SvgText>

        {/* key wells */}
        <Rect x={press.x - 5} y={press.y - 4} width={press.w + 10} height={press.h + press.depth + 8} rx={(press.h + 8) / 2} fill={P.well} />
        <Circle cx={menuKey.cx} cy={menuKey.cy + menuKey.depth / 2} r={menuKey.r + 6} fill={P.well} />
        <Circle cx={soundKey.cx} cy={soundKey.cy + soundKey.depth / 2} r={soundKey.r + 6} fill={P.well} />
      </Svg>
    </View>
  )
})
