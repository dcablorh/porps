/**
 * Key-face theme for the moving parts (lever ball, knobs, PRESS / ☰ / ♪ keys) and the body they sit on.
 * The default is the "studio" set: a soft white plastic body, no ink outlines, saturated matte caps
 * (cobalt, sunflower, coral, cyan) with a darker side for depth and a soft contact shadow.
 * EXPO_PUBLIC_CONSOLE_THEME=flat drops the shading (no gradients, thin side) for the same colours.
 */
import { createContext, useContext, type ReactNode } from 'react'

export interface Tone {
  top: string
  side: string
  glyph: string
}

export interface ConsoleTheme {
  name: 'studio' | 'flat'
  /** Show soft shading, grain and the full key depth. */
  domed: boolean
  ink: string
  press: Tone & { disabledTop: string; disabledSide: string; disabledLabel: string; pillBg: string; pillText: string }
  menuKey: Tone
  soundKey: Tone
  leverBall: Tone
  modeKnob: Tone
  stakeKnob: Tone
  stakeValue: string
  tickDot: string
}

/** Studio palette: one place for the body and cap colours. */
export const P = {
  stage: '#d9d1ea',
  body: '#f4f3f0',
  bodyEdge: '#dcdad5',
  bodyShade: '#c9c6c0',
  well: '#e9e7e2',
  label: '#8b8883',
  screw: '#4a4a4f',
  bezel: '#151517',
  slot: '#232326',
  ink: '#1b1b1f',
  cobalt: '#2f5ce8',
  cobaltSide: '#1e3fae',
  sunflower: '#ffc21f',
  sunflowerSide: '#d39a00',
  coral: '#f2675b',
  coralSide: '#c2463c',
  cyan: '#38c3d6',
  cyanSide: '#2392a3',
  magenta: '#e2338a',
  mint: '#7fd9b0',
  lavender: '#a99bf0',
  /** The single gradient accent (style guide: use exactly once). */
  pinkA: '#ff4f9a',
  pinkB: '#b01fd0',
  red: '#ef3b4a',
  alu: '#dddbd7',
  orange: '#ff8a1f',
  orangeSide: '#c45f0a',
  keycap: '#35353a',
  keycapSide: '#1c1c20',
  aluSide: '#a9a6a0',
} as const

export const DOMED_THEME: ConsoleTheme = {
  name: 'studio',
  domed: true,
  ink: P.ink,
  // One bright action key; everything else is a dark keycap or dark knob, plus the yellow ribbed roller.
  press: {
    top: P.orange,
    side: P.orangeSide,
    glyph: P.ink,
    disabledTop: P.keycap,
    disabledSide: P.keycapSide,
    disabledLabel: '#8a8a92',
    pillBg: 'rgba(0,0,0,0.16)',
    pillText: P.ink,
  },
  menuKey: { top: P.keycap, side: P.keycapSide, glyph: '#f2f2f2' },
  soundKey: { top: P.keycap, side: P.keycapSide, glyph: '#f2f2f2' },
  leverBall: { top: P.sunflower, side: P.sunflowerSide, glyph: P.ink },
  // glyph = the knob's pointer colour
  modeKnob: { top: P.keycap, side: P.keycapSide, glyph: P.cyan },
  stakeKnob: { top: P.keycap, side: P.keycapSide, glyph: P.sunflower },
  stakeValue: '#f5f5f5',
  tickDot: P.cyan,
}

export const FLAT_THEME: ConsoleTheme = { ...DOMED_THEME, name: 'flat', domed: false }

const Ctx = createContext<ConsoleTheme>(DOMED_THEME)
export const ConsoleThemeProvider = ({ theme, children }: { theme: ConsoleTheme; children: ReactNode }) => <Ctx.Provider value={theme}>{children}</Ctx.Provider>
export const useConsoleTheme = () => useContext(Ctx)

export const DEFAULT_CONSOLE_THEME: ConsoleTheme = process.env.EXPO_PUBLIC_CONSOLE_THEME === 'flat' ? FLAT_THEME : DOMED_THEME
