/**
 * PORPS neon handheld tokens. One dark palette for the screen and every page (near-black glass, glowing mint / yellow /
 * red, a synthwave grid), and two switchable SHELL finishes for the device body: frosted orange over a purple back
 * (default) and smoked clear. The names (POP, ground, surface, brand…) are kept from the earlier Pop Trade pass so every
 * screen keeps reading the same keys; only the values changed.
 *
 * `POP` and `SHELL` always hold the CURRENT values and are mutated in place by setPopTheme(), so code that reads them at
 * render time follows the switch; the app re-mounts on a change (see PopThemeRoot in app/_layout).
 */
import { useSyncExternalStore } from 'react'

/** The shell finish. */
export type PopThemeName = 'orange' | 'smoked'

/** Screen + page palette: the same in both shells. */
const NEON = {
  /** page / screen background */
  ground: '#080b0a',
  /** cards, sheets, inputs */
  surface: '#101614',
  /** secondary cards, tracks, tags */
  surfaceTint: '#17201d',
  /** primary text */
  ink: '#e9fff3',
  /** secondary text */
  inkMuted: '#8aa398',
  /** hairline outlines (glass edges) */
  outline: 'rgba(233,255,243,0.16)',
  /** the primary action / selection: neon mint */
  brand: '#3dff9a',
  onBrand: '#04130b',
  /** gains, buy, "go" */
  lime: '#3dff9a',
  pink: '#ff4fd8',
  /** coins, points, highlights */
  sunburst: '#ffd23a',
  tangerine: '#ff8a3d',
  /** losses, sell, errors */
  ember: '#ff4d4d',
  sky: '#3dd8ff',
  mint: '#2ee6c8',
  /** text on any bright neon fill */
  onBright: '#06110b',
  /** hard bottom edge under keys and buttons */
  press: '#000000',
}

export type PopTokens = typeof NEON
export const POP: PopTokens = { ...NEON }

/** Device-body finishes (only the handheld art reads these). */
const SHELLS = {
  orange: {
    stage: '#d8cfe9',
    body: '#ff7a1f',
    bodyOpacity: 0.86,
    back: '#7a3fe0',
    rim: '#ffc08f',
    pcb: '#ffd9b5',
    pcbOpacity: 0.32,
    gasket: '#1d1410',
    screw: '#d9dadc',
    pill: '#f1f2f4',
    pillEdge: '#b9bcc2',
    caption: '#3b1a05',
    statusBar: 'dark' as 'dark' | 'light',
  },
  smoked: {
    stage: '#e6e7eb',
    body: '#3e4148',
    bodyOpacity: 0.7,
    back: '#2a2c31',
    rim: '#d7dae0',
    pcb: '#b8bec8',
    pcbOpacity: 0.28,
    gasket: '#121315',
    screw: '#d3d5d9',
    pill: '#f1f2f4',
    pillEdge: '#a9adb4',
    caption: '#e9ebef',
    statusBar: 'dark' as 'dark' | 'light',
  },
}
export type ShellTokens = typeof SHELLS.orange
export const SHELL: ShellTokens = { ...SHELLS.orange }

/** Fonts loaded in the root layout: Chakra Petch, a squared techy face, for everything. */
export const POP_FONT = {
  display: 'ChakraPetch_700Bold',
  body: 'ChakraPetch_500Medium',
  heavy: 'ChakraPetch_600SemiBold',
  label: 'ChakraPetch_600SemiBold',
}

export const RADIUS = { sm: 14, md: 22, lg: 32, pill: 1600 }
export const OUTLINE_W = 1.5
export const PRESS_EDGE = 4

/** Neon text glow (React Native text shadow) for a colour. */
export const glow = (color: string, radius = 14) => ({ textShadowColor: color, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: radius })

let current: PopThemeName = 'orange'
const listeners = new Set<() => void>()

export function setPopTheme(name: PopThemeName) {
  if (name === current) return
  current = name
  Object.assign(SHELL, SHELLS[name])
  listeners.forEach((l) => l())
}

export const popThemeName = () => current

/** Re-renders on a shell change; the value doubles as a React key to re-mount a subtree. */
export function usePopTheme(): PopThemeName {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
    () => current,
  )
}

/**
 * A StyleSheet that follows the theme: `make` runs again the first time a style is read after a change.
 * Use instead of a module-level StyleSheet.create whenever the styles read POP / L / P / SHELL tokens.
 */
export function liveStyles<T extends object>(make: () => T): T {
  let cache: T | null = null
  let builtFor: PopThemeName | null = null
  return new Proxy({} as T, {
    get(_, key) {
      if (!cache || builtFor !== current) {
        cache = make()
        builtFor = current
      }
      return (cache as Record<string | symbol, unknown>)[key]
    },
  })
}
