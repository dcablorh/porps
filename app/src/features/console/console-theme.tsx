/**
 * Console theme in Pop Trade (DESIGN.md): the handheld is a sticker-book object. White plastic body with a 2px outline
 * and a hard near-black edge instead of a soft shadow; keys are pills with the press edge; knobs are flat rainbow coins
 * with an inner ring; no gradients. Every value reads the CURRENT Pop theme (Daylight / Night), so build it at render.
 * EXPO_PUBLIC_CONSOLE_THEME=flat keeps the same colours with a thinner press edge.
 */
import { createContext, useContext, type ReactNode } from 'react'
import { POP } from '../theme/pop-theme'

export interface Tone {
  top: string
  side: string
  glyph: string
}

export interface ConsoleTheme {
  name: 'pop' | 'flat'
  /** Full press edge and decorations (stickers, ribs). */
  domed: boolean
  ink: string
  outline: string
  press: Tone & { disabledTop: string; disabledSide: string; disabledLabel: string; pillBg: string; pillText: string }
  menuKey: Tone
  soundKey: Tone
  leverBall: Tone
  modeKnob: Tone
  stakeKnob: Tone
  stakeValue: string
  tickDot: string
}

/**
 * Body and cap colours, as live getters on the Pop tokens. The old names (sunflower, keycap, well…) are kept so the
 * shell and keys read the same keys; `side` colours are now the hard press edge.
 */
export const P = {
  get stage() { return POP.ground },
  get body() { return POP.surface },
  get bodyEdge() { return POP.outline },
  get bodyShade() { return POP.press },
  get well() { return POP.surfaceTint },
  get label() { return POP.inkMuted },
  get screw() { return POP.outline },
  get bezel() { return POP.outline },
  get slot() { return POP.surfaceTint },
  get ink() { return POP.ink },
  get outline() { return POP.outline },
  get cobalt() { return POP.brand },
  get cobaltSide() { return POP.press },
  get sunflower() { return POP.sunburst },
  get sunflowerSide() { return POP.press },
  get coral() { return POP.tangerine },
  get coralSide() { return POP.press },
  get cyan() { return POP.sky },
  get cyanSide() { return POP.press },
  get magenta() { return POP.pink },
  get mint() { return POP.mint },
  get lavender() { return POP.surfaceTint },
  get pinkA() { return POP.pink },
  get pinkB() { return POP.pink },
  get red() { return POP.ember },
  get alu() { return POP.surface },
  get aluSide() { return POP.press },
  get orange() { return POP.tangerine },
  get orangeSide() { return POP.press },
  get keycap() { return POP.surface },
  get keycapSide() { return POP.press },
  get lime() { return POP.lime },
  get pink() { return POP.pink },
}

export function buildConsoleTheme(flat = false): ConsoleTheme {
  const edge = POP.press
  return {
    name: flat ? 'flat' : 'pop',
    domed: !flat,
    ink: POP.ink,
    outline: POP.outline,
    // the one primary action: brand fill, on-brand label
    press: {
      top: POP.brand,
      side: edge,
      glyph: POP.onBrand,
      disabledTop: POP.surfaceTint,
      disabledSide: edge,
      disabledLabel: POP.inkMuted,
      pillBg: POP.sunburst,
      pillText: POP.onBright,
    },
    menuKey: { top: POP.sunburst, side: edge, glyph: POP.onBright },
    soundKey: { top: POP.pink, side: edge, glyph: POP.onBright },
    leverBall: { top: POP.lime, side: edge, glyph: POP.onBright },
    // knobs are coins: glyph = the pointer notch colour
    modeKnob: { top: POP.sky, side: edge, glyph: POP.onBright },
    stakeKnob: { top: POP.sunburst, side: edge, glyph: POP.onBright },
    stakeValue: POP.onBright,
    tickDot: POP.onBright,
  }
}

const FLAT = process.env.EXPO_PUBLIC_CONSOLE_THEME === 'flat'
const Ctx = createContext<ConsoleTheme>(buildConsoleTheme(FLAT))
export const ConsoleThemeProvider = ({ theme, children }: { theme: ConsoleTheme; children: ReactNode }) => <Ctx.Provider value={theme}>{children}</Ctx.Provider>
export const useConsoleTheme = () => useContext(Ctx)
/** Build per render (the Pop theme can change); see console-host. */
export const currentConsoleTheme = () => buildConsoleTheme(FLAT)
