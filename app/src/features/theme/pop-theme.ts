/**
 * PORPS "arcade sketchpad" tokens — Aaply + Obscura, warmed toward Playdate.
 *
 * Light only: Cloud Canvas ground, Paper White cards, warm Carbon ink, Sunbeam Yellow as the brand fill,
 * Electric Violet as the interactive voice, Annotation Red for losses, Signal Blue for charts, Signal Orange for
 * LIVE/urgency only. Pixel display type (Jersey 10) carries every number; Manrope carries everything readable.
 *
 * The key names (POP, ground, surface, brand…) are kept from the earlier Pop Trade pass so every screen keeps
 * reading the same keys; only the values changed. Full rationale: docs/design/porps-arcade-sketchpad.md.
 *
 * `POP` and `SHELL` always hold the CURRENT values and are mutated in place by setPopTheme(), so code that reads
 * them at render time follows the switch; the app re-mounts on a change (see PopThemeRoot in app/_layout).
 */
import { useSyncExternalStore } from 'react'

/** The device finish. Both are light now — only the body colour changes. */
export type PopThemeName = 'orange' | 'smoked'

/** Screen + page palette: the same in both shells. */
const NEON = {
  /** page / screen background — Cloud Canvas */
  ground: '#f2f2f2',
  /** cards, sheets, inputs — Paper White */
  surface: '#ffffff',
  /** secondary cards, tracks, tags, off state — Fog */
  surfaceTint: '#efefef',
  /** primary text — warm Carbon (Playdate: never #000) */
  ink: '#312f27',
  /** secondary text — Slate Pencil */
  inkMuted: '#5c6066',
  /** hairline outlines, dividers, dot grid */
  outline: '#e6e6e6',
  /** the primary action / selection: Sunbeam Yellow */
  brand: '#ffc500',
  onBrand: '#312f27',
  /** gain / up / "go" — yellow, never green (keeps the palette at four hues) */
  lime: '#ffc500',
  /** Peach Wash — soft grouped-block wash, never a full screen */
  pink: '#ff8562',
  /** coins, points, highlights — same yellow, no second one */
  sunburst: '#ffc500',
  /**
   * Electric Violet — the interactive voice: links, glyphs, focus, secondary emphasis. Interactive only; never body
   * text and never a large background fill.
   */
  violet: '#7700ff',
  /** Signal Orange — LIVE / urgency only (the dot, the countdown edge). No longer a generic accent. */
  tangerine: '#ff5e24',
  /** loss, sell, errors — Annotation Red */
  ember: '#f34646',
  /** chart line, range band — Signal Blue */
  sky: '#466cf3',
  /** atmospheric tint blocks — Cloud Mist */
  mint: '#e3f1fe',
  /** warm callout surface — Sand */
  sand: '#e9e4d9',
  /** mid-gray "product on a stage" band */
  stage: '#788086',
  /** text on any bright fill */
  onBright: '#312f27',
  /** pressed edge under keys (flat systems have no shadow, but keys still sink) */
  press: '#c9cccf',
}

export type PopTokens = typeof NEON
export const POP: PopTokens = { ...NEON }

/** Device-body finishes (the handheld art reads only these). Both light. */
const SHELLS = {
  orange: {
    stage: '#e3f1fe',
    body: '#ffffff',
    bodyOpacity: 1,
    back: '#6c3200',
    rim: '#ff5e24',
    pcb: '#e6e51e',
    pcbOpacity: 0.5,
    gasket: '#c9cccf',
    screw: '#232629',
    pill: '#f2f2f2',
    pillEdge: '#989ea4',
    caption: '#232629',
    statusBar: 'dark' as 'dark' | 'light',
  },
  smoked: {
    stage: '#f2f2f2',
    body: '#ffffff',
    bodyOpacity: 1,
    back: '#232629',
    rim: '#e6e51e',
    pcb: '#466cf3',
    pcbOpacity: 0.35,
    gasket: '#c9cccf',
    screw: '#232629',
    pill: '#eceff2',
    pillEdge: '#989ea4',
    caption: '#232629',
    statusBar: 'dark' as 'dark' | 'light',
  },
}
export type ShellTokens = typeof SHELLS.orange
export const SHELL: ShellTokens = { ...SHELLS.orange }

/**
 * Fonts loaded in the root layout. Jersey 10 is the pixel display face — display sizes only (>= 20px), it is
 * unreadable below that. Manrope carries body, labels, buttons and every table row.
 */
export const POP_FONT = {
  display: 'Jersey10_400Regular',
  body: 'Manrope_500Medium',
  heavy: 'Manrope_600SemiBold',
  label: 'Manrope_700Bold',
  regular: 'Manrope_400Regular',
  black: 'Manrope_800ExtraBold',
}

export const RADIUS = { sm: 16, md: 22, lg: 28, pill: 1600 }
/** Flat system: no outline ring by default, keys sink by this much when pressed. */
export const OUTLINE_W = 0
export const PRESS_EDGE = 4

/**
 * The only two elevations in the system. Cards get the soft cool stack; the floating tab bar / nav gets the single
 * soft drop. Never both on one element, and never a coloured glow.
 */
export const CARD_SHADOW = {
  shadowColor: '#0f2234',
  shadowOffset: { width: 0, height: 7 },
  shadowOpacity: 0.07,
  shadowRadius: 12,
  elevation: 2,
} as const

export const FLOAT_SHADOW = {
  shadowColor: '#000000',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.18,
  shadowRadius: 10,
  elevation: 6,
} as const

/**
 * There is no text glow any more — the system is flat. Kept as a no-op so every existing call site compiles and
 * nothing silently reintroduces a neon halo.
 */
export const glow = (_color: string, _radius = 14) => ({}) as const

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
