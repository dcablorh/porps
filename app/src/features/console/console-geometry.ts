/**
 * TickBox v2 geometry (console-spec §1.1, console-geometry.json v2.0-tickbox). Port of
 * prototype/device.js geom(). Pure numbers: every part positions itself from this, so
 * taller phones only grow the screen rect and the deck stays a fixed 226dp.
 * Screen insets at the baseline: L16 T64 R22 B272.
 */
export interface ConsoleInsets {
  top: number
  bottom: number
}

export const DECK_H = 226
export const DIAL_ANGLES = [-120, -60, 0, 60, 120] as const
export const LEVER_TRAVEL = 46
const r1 = (v: number) => Math.round(v * 10) / 10

export function consoleGeometry(W: number, H: number, insets: ConsoleInsets = { top: 36, bottom: 24 }) {
  const bt = Math.max(38, insets.top + 2)
  const bb = H - Math.max(24, insets.bottom) - 6
  const fx = 4
  const fw = W - 14
  const fr = fx + fw
  const deckY = bb - DECK_H
  const screen = { x: 16, y: bt + 26, w: W - 38, h: deckY - 16 - (bt + 26), r: 8 }
  const cy = deckY + 80
  return {
    W,
    H,
    bt,
    bb,
    fx,
    fw,
    fr,
    deckY,
    rBody: 34,
    notch: { y: deckY + 2, r: 9 },
    screen,
    bezel: { x: 10, y: bt + 20, w: W - 26, h: screen.h + 12, r: 14 },
    mode: { cx: r1(fx + fw * 0.2), cy, rWell: 50, rKnob: 36, hKnob: 7 },
    stake: { cx: r1(fx + fw * 0.8), cy, rWell: 50, rKnob: 36, hKnob: 7 },
    lever: { cx: r1(fx + fw / 2), mid: cy, up: cy - LEVER_TRAVEL, down: cy + LEVER_TRAVEL, travel: LEVER_TRAVEL, slotW: 36, slotH: 132, slotY: cy - 66, ballR: 19 },
    press: { x: fx + 70, y: deckY + 160, w: fw - 140, h: 52, depth: 6 },
    menuKey: { cx: fx + 40, cy: deckY + 186, r: 22, depth: 6 },
    soundKey: { cx: fr - 40, cy: deckY + 186, r: 22, depth: 6 },
    insets: { left: 16, top: bt + 26, right: 22, bottom: H - (deckY - 16) },
  }
}

export type ConsoleGeometry = ReturnType<typeof consoleGeometry>
