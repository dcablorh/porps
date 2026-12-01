/**
 * Pop Trade tokens (docs: DESIGN.md / tokens.css): Daylight (default) and Night market.
 * `POP` always holds the CURRENT theme's values. It is mutated in place by setPopTheme(), so code that reads it
 * at render time (inline styles, SVG props) follows the theme; the app re-mounts on a theme change (see PopThemeRoot).
 * The class-based pages follow the same switch through Uniwind's light/dark themes (global.css).
 */
import { useSyncExternalStore } from 'react'
import { Uniwind } from 'uniwind'

export type PopThemeName = 'daylight' | 'night'

const RAINBOW = {
  lime: '#d3ff56',
  pink: '#ff54bb',
  sunburst: '#ffd731',
  tangerine: '#ff8a00',
  ember: '#fb4903',
  sky: '#4da2ff',
  mint: '#55db9c',
  onBright: '#1c1c1c',
  /** The hard bottom "press" edge is always this near-black, in both themes. */
  press: '#1c1c1c',
}

const DAYLIGHT = {
  ground: '#fff1eb',
  surface: '#ffffff',
  surfaceTint: '#e2dffe',
  ink: '#1c1c1c',
  inkMuted: '#5b556d',
  outline: '#1c1c1c',
  brand: '#5c4ade',
  onBrand: '#ffffff',
  ...RAINBOW,
}

const NIGHT: typeof DAYLIGHT = {
  ground: '#3c315b',
  surface: '#4b3f72',
  surfaceTint: '#5a4d86',
  ink: '#fdfcfe',
  inkMuted: '#d9d3f0',
  outline: '#fdfcfe',
  brand: '#ab9ff2',
  onBrand: '#1c1c1c',
  ...RAINBOW,
}

export type PopTokens = typeof DAYLIGHT
export const POP: PopTokens = { ...DAYLIGHT }

/** Fonts loaded in the root layout (Bowlby One + Nunito). */
export const POP_FONT = {
  display: 'BowlbyOne_400Regular',
  body: 'Nunito_700Bold',
  heavy: 'Nunito_800ExtraBold',
  label: 'Nunito_900Black',
}

export const RADIUS = { sm: 16, md: 28, lg: 40, pill: 1600 }
export const OUTLINE_W = 2
export const PRESS_EDGE = 4

let current: PopThemeName = 'daylight'
const listeners = new Set<() => void>()

export function setPopTheme(name: PopThemeName) {
  if (name === current) return
  current = name
  Object.assign(POP, name === 'night' ? NIGHT : DAYLIGHT)
  try {
    Uniwind.setTheme(name === 'night' ? 'dark' : 'light')
  } catch {
    // class themes are optional; inline styles still follow POP
  }
  listeners.forEach((l) => l())
}

export const popThemeName = () => current

/** Re-renders on theme change; the value doubles as a React key to re-mount a subtree. */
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
 * A StyleSheet that follows the Pop theme: `make` runs again the first time a style is read after a theme change.
 * Use instead of a module-level StyleSheet.create whenever the styles read POP / L / P tokens.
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
