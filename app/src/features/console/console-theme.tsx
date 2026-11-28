/**
 * Key-face theme for the moving parts (lever knob, dial rotors, press bar). The shell art
 * lives only in console-shell.tsx; this keeps the KEYS swappable too, so the fuller
 * handheld body (soft-3D, domed keys) can land as a theme + shell swap without touching
 * gesture or mode code.
 */
import { createContext, useContext, type ReactNode } from 'react'

export interface KeyFace {
  face: string
  border: string
  /** Offset plate under the key (riso misregistration / future drop shadow). */
  plate: string | null
  plateOffset: number
  /** Inner highlight for a domed look; null = flat print. */
  dome: string | null
}

export interface ConsoleTheme {
  name: string
  lever: KeyFace & { grip: string }
  stakeRotor: KeyFace
  modeRotor: KeyFace
  offRotor: KeyFace
  pointer: string
  tickDot: string
  press: KeyFace & { disabledFace: string; label: string; disabledLabel: string; pillBg: string; pillText: string }
}

const INK = '#1a1a1a'

/** Flat riso print (current placeholder). */
export const RISO_THEME: ConsoleTheme = {
  name: 'riso',
  lever: { face: '#f4ed36', border: INK, plate: '#ac4f98', plateOffset: 3, dome: null, grip: INK },
  stakeRotor: { face: '#f4ed36', border: INK, plate: '#ac4f98', plateOffset: 4, dome: null },
  modeRotor: { face: '#f9f5f2', border: INK, plate: '#ac4f98', plateOffset: 4, dome: null },
  offRotor: { face: '#d8d4d0', border: 'rgba(26,26,26,0.45)', plate: null, plateOffset: 0, dome: null },
  pointer: INK,
  tickDot: '#f4ed36',
  press: {
    face: '#f4ed36',
    border: INK,
    plate: INK,
    plateOffset: 5,
    dome: null,
    disabledFace: '#61609a',
    label: INK,
    disabledLabel: 'rgba(249,245,242,0.75)',
    pillBg: INK,
    pillText: '#f4ed36',
  },
}

/** Soft-3D handheld placeholder: same colours, domed highlight on every key. Art TBD by Designer. */
export const HANDHELD_THEME: ConsoleTheme = {
  ...RISO_THEME,
  name: 'handheld',
  lever: { ...RISO_THEME.lever, plate: 'rgba(26,26,26,0.35)', dome: 'rgba(255,255,255,0.55)' },
  stakeRotor: { ...RISO_THEME.stakeRotor, plate: 'rgba(26,26,26,0.35)', dome: 'rgba(255,255,255,0.5)' },
  modeRotor: { ...RISO_THEME.modeRotor, plate: 'rgba(26,26,26,0.35)', dome: 'rgba(255,255,255,0.7)' },
  press: { ...RISO_THEME.press, plate: 'rgba(26,26,26,0.45)', dome: 'rgba(255,255,255,0.45)' },
}

const Ctx = createContext<ConsoleTheme>(RISO_THEME)
export const ConsoleThemeProvider = ({ theme, children }: { theme: ConsoleTheme; children: ReactNode }) => <Ctx.Provider value={theme}>{children}</Ctx.Provider>
export const useConsoleTheme = () => useContext(Ctx)

/** EXPO_PUBLIC_CONSOLE_THEME=handheld switches the key faces. */
export const DEFAULT_CONSOLE_THEME: ConsoleTheme = process.env.EXPO_PUBLIC_CONSOLE_THEME === 'handheld' ? HANDHELD_THEME : RISO_THEME
