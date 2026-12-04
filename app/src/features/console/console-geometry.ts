/**
 * Handheld geometry (neon deck). Pure numbers: every part positions itself from this. Sizes are drawn at a 379dp-wide
 * body and scale with the window width (`s`); taller phones only grow the screen.
 *
 * Layout (top to bottom): the screen fills the top of the body with a notch cut out of its bottom-right corner; the red
 * ACTION key sits in that notch. Under the screen, two green CALL keys (▲ up, ▼ down) on the left, the yellow STAKE wheel
 * under the red key on the right, and a bottom row with the MENU and HOME pills and the little stake window.
 */
export interface ConsoleInsets {
  top: number
  bottom: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Mode-knob angles, still used by the 3D knob art and older helpers. */
export const DIAL_ANGLES = [-120, -60, 0, 60, 120] as const
/** Lever travel, still used by the (unused on the deck) SwitchLever component. */
export const LEVER_TRAVEL = 46
const r1 = (v: number) => Math.round(v * 10) / 10

export function consoleGeometry(W: number, H: number, insets: ConsoleInsets = { top: 36, bottom: 24 }) {
  const bt = Math.max(38, insets.top + 2)
  const bb = H - Math.max(24, insets.bottom) - 6
  const fx = 4
  const fw = W - 14
  const fr = fx + fw
  const s = Math.min(1.15, Math.max(0.82, fw / 379))
  const DECK_H = r1(232 * s)
  const deckY = r1(bb - DECK_H)

  const pad = r1(16 * s)
  const gap = r1(12 * s)

  // red ACTION key, half inside the screen's notch
  const actW = r1(126 * s)
  const act: Rect = { x: r1(fr - pad - actW), y: r1(deckY - 46 * s), w: actW, h: r1(94 * s) }

  // the screen: a rounded rect whose bottom-right corner is cut around the action key
  const screenX = 16
  const screenY = bt + 26
  const screenBottom = r1(deckY + 38 * s)
  const notch = { x: r1(act.x - 12 * s), y: r1(act.y - 12 * s) }
  const screen = { x: screenX, y: screenY, w: W - 38, h: r1(screenBottom - screenY), r: 14 }
  /** Where mode content lives: the full-width part above the notch. */
  const content: Rect = { x: screenX, y: screenY, w: screen.w, h: r1(notch.y - screenY) }
  /** The strip left of the notch: action label, hint and help. */
  const strip: Rect = { x: screenX, y: notch.y, w: r1(notch.x - screenX), h: r1(screenBottom - notch.y) }

  // two green CALL keys
  const callY = r1(screenBottom + 16 * s)
  const callH = r1(86 * s)
  const callW = r1((act.x - gap - (fx + pad) - gap) / 2)
  const up: Rect = { x: r1(fx + pad), y: callY, w: callW, h: callH }
  const down: Rect = { x: r1(up.x + callW + gap), y: callY, w: callW, h: callH }

  // yellow STAKE wheel under the action key
  const wheelW = r1(62 * s)
  const wheel: Rect = { x: r1(act.x + act.w / 2 - wheelW / 2), y: r1(act.y + act.h + 18 * s), w: wheelW, h: r1(122 * s) }
  /** The recessed slot the wheel turns in. */
  const wheelSlot: Rect = { x: r1(wheel.x - 8 * s), y: r1(wheel.y - 8 * s), w: r1(wheel.w + 16 * s), h: r1(wheel.h + 16 * s) }

  // bottom row: MENU and HOME pills, then the stake window
  const rowY = r1(callY + callH + 18 * s)
  const pillW = r1(70 * s)
  const pillH = r1(28 * s)
  const menu: Rect = { x: r1(fx + pad), y: rowY, w: pillW, h: pillH }
  const home: Rect = { x: r1(menu.x + pillW + 10 * s), y: rowY, w: pillW, h: pillH }
  const winX = r1(home.x + pillW + 12 * s)
  const stakeWin: Rect = { x: winX, y: r1(rowY - 12 * s), w: r1(wheelSlot.x - 12 * s - winX), h: r1(50 * s) }

  return {
    W,
    H,
    s,
    bt,
    bb,
    fx,
    fw,
    fr,
    deckY,
    rBody: r1(30 * s),
    screen,
    notch,
    content,
    strip,
    act,
    up,
    down,
    wheel,
    wheelSlot,
    menu,
    home,
    stakeWin,
    /** depth of the hard edge under every key */
    depth: r1(6 * s),
    insets: { left: 16, top: screenY, right: 22, bottom: H - screenBottom },
  }
}

export type ConsoleGeometry = ReturnType<typeof consoleGeometry>
