import { useMemo } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg'
import { C } from './tokens'

export interface SparkLine {
  value: number
  label: string
  color: string
}

/** Night-plate sparkline (react-native-svg) with optional horizontal reference lines (entry / liquidation). */
export function Sparkline({ points, lines = [], width = 330, height = 150 }: { points: number[]; lines?: SparkLine[]; width?: number; height?: number }) {
  const { path, dot, y } = useMemo(() => {
    const vals = [...points, ...lines.map((l) => l.value)].filter((v) => Number.isFinite(v))
    if (points.length < 2 || vals.length === 0) return { path: '', dot: null as null | { x: number; y: number }, y: (_: number) => height / 2 }
    let lo = Math.min(...vals)
    let hi = Math.max(...vals)
    if (hi - lo < 1e-9) {
      lo -= 1
      hi += 1
    }
    const pad = (hi - lo) * 0.12
    lo -= pad
    hi += pad
    const yy = (v: number) => height - 8 - ((v - lo) / (hi - lo)) * (height - 16)
    const step = (width - 16) / Math.max(1, points.length - 1)
    const d = points.map((v, i) => `${i === 0 ? 'M' : 'L'}${(8 + i * step).toFixed(1)} ${yy(v).toFixed(1)}`).join('')
    return { path: d, dot: { x: 8 + (points.length - 1) * step, y: yy(points[points.length - 1]) }, y: yy }
  }, [points, lines, width, height])

  return (
    <View style={{ borderRadius: 6, borderWidth: 2, borderColor: C.inkBlack, backgroundColor: C.nightPlate, overflow: 'hidden', width, height }}>
      <Svg width={width} height={height}>
        {[1, 2, 3].map((i) => (
          <Line key={`h${i}`} x1={0} x2={width} y1={(height / 4) * i} y2={(height / 4) * i} stroke={C.boneWhite} strokeOpacity={0.06} strokeWidth={1} />
        ))}
        {[1, 2, 3, 4, 5].map((i) => (
          <Line key={`v${i}`} y1={0} y2={height} x1={(width / 6) * i} x2={(width / 6) * i} stroke={C.boneWhite} strokeOpacity={0.06} strokeWidth={1} />
        ))}
        {lines.map((l) => (
          <G2 key={l.label} y={y(l.value)} color={l.color} label={l.label} width={width} />
        ))}
        {path ? <Path d={path} fill="none" stroke={C.hiVisYellow} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" /> : null}
        {dot ? (
          <>
            <Circle cx={dot.x} cy={dot.y} r={9} fill={C.hiVisYellow} fillOpacity={0.25} />
            <Circle cx={dot.x} cy={dot.y} r={5} fill={C.boneWhite} stroke={C.inkBlack} strokeWidth={2} />
          </>
        ) : null}
      </Svg>
    </View>
  )
}

function G2({ y, color, label, width }: { y: number; color: string; label: string; width: number }) {
  const w = label.length * 6.4 + 12
  return (
    <>
      <Line x1={0} x2={width} y1={y} y2={y} stroke={color} strokeWidth={2} strokeDasharray="6 6" />
      <Rect x={6} y={y - 18} width={w} height={16} rx={3} fill={color} />
      <SvgText x={12} y={y - 6} fontSize={10} fontWeight="700" fill={C.inkBlack}>
        {label}
      </SvgText>
    </>
  )
}
