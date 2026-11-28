/**
 * ConsoleShell: the TickBox v2 body (console-spec §1, §9 "fast path"). Draws every static part
 * from the Designer's pre-rendered SVG (console-shell-assets.ts) through react-native-svg's
 * SvgXml. Moving parts (knobs, lever, keys) and the screen are RN views over it.
 *
 * This is the ONLY file that knows how the body is drawn. The SVG is exact at 360x800 and
 * Seeker 392.7x872.7. For other windows it is cut in three bands and the middle band (inside
 * the screen recess, plain fill) is stretched, so the deck stays 226dp and only the screen
 * grows. Width is scaled uniformly (≤ a few % off on very wide phones).
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import type { ConsoleGeometry } from './console-geometry'
import { SHELL_360, SHELL_360_LOWDATA, SHELL_SEEKER, type ShellAsset } from './console-shell-assets'

/** Asset y-range that is flat (screen recess + bezel sides): safe to stretch. */
const STRETCH_FROM = 80
const STRETCH_TO = 500
const STAGE = '#8584bd'

export function pickShellAsset(W: number, lowData?: boolean): ShellAsset {
  if (lowData) return SHELL_360_LOWDATA
  return W >= (SHELL_360.w + SHELL_SEEKER.w) / 2 ? SHELL_SEEKER : SHELL_360
}

/** Where the three asset bands land for a window; exported for the geometry check. */
export function shellBands(g: Pick<ConsoleGeometry, 'W' | 'H' | 'bt' | 'bb'>, a: Pick<ShellAsset, 'w' | 'h'>) {
  const dt = g.bt - 38
  const shift = g.bb - (a.h - 30)
  const midH = STRETCH_TO + shift - (STRETCH_FROM + dt)
  return {
    sx: g.W / a.w,
    identity: Math.abs(dt) < 0.5 && Math.abs(shift) < 0.5 && Math.abs(g.W - a.w) < 0.5,
    top: { from: 0, to: STRETCH_FROM, y: dt },
    mid: { from: STRETCH_FROM, to: STRETCH_TO, y: STRETCH_FROM + dt, h: midH, sy: midH / (STRETCH_TO - STRETCH_FROM) },
    bottom: { from: STRETCH_TO, to: a.h, y: STRETCH_TO + shift },
  }
}

function Band({ asset, W, y, h, from, to, sy }: { asset: ShellAsset; W: number; y: number; h: number; from: number; to: number; sy: number }) {
  const sx = W / asset.w
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: y, width: W, height: h, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', left: 0, top: -from * sy }}>
        <SvgXml xml={asset.xml} width={asset.w * sx} height={asset.h * sy} preserveAspectRatio="none" />
      </View>
    </View>
  )
}

export const ConsoleShell = React.memo(function ConsoleShell({ g, lowData }: { g: ConsoleGeometry; lowData?: boolean }) {
  const a = pickShellAsset(g.W, lowData)
  const b = shellBands(g, a)
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: STAGE, overflow: 'hidden' }]}>
      {b.identity ? (
        <SvgXml xml={a.xml} width={g.W} height={g.H} preserveAspectRatio="none" />
      ) : (
        <>
          <Band asset={a} W={g.W} y={b.top.y} h={b.top.to - b.top.from + 0.5} from={b.top.from} to={b.top.to} sy={1} />
          <Band asset={a} W={g.W} y={b.mid.y} h={b.mid.h + 0.5} from={b.mid.from} to={b.mid.to} sy={b.mid.sy} />
          <Band asset={a} W={g.W} y={b.bottom.y} h={a.h - b.bottom.from} from={b.bottom.from} to={b.bottom.to} sy={1} />
        </>
      )}
    </View>
  )
})
