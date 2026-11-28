/**
 * Key-face theme for the moving parts (lever ball, knobs, PRESS / ☰ / ♪ keys). The body art
 * lives only in console-shell.tsx; this keeps the KEYS swappable as well. Default is the
 * TickBox v2 domed set (spec §4–5): chunky caps with a visible side, gloss and specular.
 * EXPO_PUBLIC_CONSOLE_THEME=flat gives the earlier flat-print faces (no gloss, 2dp side).
 */
import { createContext, useContext, type ReactNode } from 'react'

export interface Tone {
  top: string
  side: string
  glyph: string
}

export interface ConsoleTheme {
  name: 'domed' | 'flat'
  /** Show gloss gradients + specular highlights and the full key depth. */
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

const INK = '#1a1a1a'

export const DOMED_THEME: ConsoleTheme = {
  name: 'domed',
  domed: true,
  ink: INK,
  press: { top: '#f4ed36', side: '#c2b91c', glyph: INK, disabledTop: '#9b9ac9', disabledSide: '#61609a', disabledLabel: 'rgba(249,245,242,0.85)', pillBg: INK, pillText: '#f4ed36' },
  menuKey: { top: '#8584bd', side: '#61609a', glyph: '#f9f5f2' },
  soundKey: { top: '#ac4f98', side: '#7a346c', glyph: '#f9f5f2' },
  leverBall: { top: '#f4ed36', side: '#c2b91c', glyph: INK },
  modeKnob: { top: '#f4ed36', side: '#c2b91c', glyph: INK },
  stakeKnob: { top: '#ac4f98', side: '#7a346c', glyph: '#f9f5f2' },
  stakeValue: '#f9f5f2',
  tickDot: '#f4ed36',
}

export const FLAT_THEME: ConsoleTheme = { ...DOMED_THEME, name: 'flat', domed: false }

const Ctx = createContext<ConsoleTheme>(DOMED_THEME)
export const ConsoleThemeProvider = ({ theme, children }: { theme: ConsoleTheme; children: ReactNode }) => <Ctx.Provider value={theme}>{children}</Ctx.Provider>
export const useConsoleTheme = () => useContext(Ctx)

export const DEFAULT_CONSOLE_THEME: ConsoleTheme = process.env.EXPO_PUBLIC_CONSOLE_THEME === 'flat' ? FLAT_THEME : DOMED_THEME
