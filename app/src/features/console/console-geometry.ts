/**
 * Press Deck geometry (console-spec §1.1). Pure numbers, no React: every component
 * positions itself from this, so taller phones only grow the screen rect and the
 * deck stays a fixed 210dp. Baselines live in solgo-design/brand/console/console-geometry.json.
 */
export interface ConsoleInsets {
  top: number
  bottom: number
}

export const DECK_H = 210
export const DIAL_ANGLES = [-120, -60, 0, 60, 120] as const

export function consoleGeometry(W: number, H: number, insets: ConsoleInsets = { top: 36, bottom: 24 }) {
  const top = Math.max(46, insets.top + 10)
  const deckY = H - Math.max(24, insets.bottom) - 214
  const screenH = deckY - 16 - top
  return {
    W,
    H,
    deckY,
    bezel: { x: 10, y: top - 4, w: W - 20, h: screenH + 8, r: 8 },
    screen: { x: 14, y: top, w: W - 28, h: screenH, r: 6 },
    deck: { x: 10, y: deckY, w: W - 20, h: DECK_H, r: 8 },
    mode: { cx: W * 0.2, cy: deckY + 78, rWell: 50, rRotor: 34 },
    stake: { cx: W * 0.8, cy: deckY + 78, rWell: 50, rRotor: 34 },
    lever: { cx: W / 2, slotY: deckY + 18, slotH: 120, up: deckY + 34, mid: deckY + 78, down: deckY + 122, knobR: 22 },
    press: { x: 22, y: deckY + 146, w: W - 44, h: 52 },
  }
}

export type ConsoleGeometry = ReturnType<typeof consoleGeometry>
