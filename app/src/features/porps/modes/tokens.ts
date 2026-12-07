import { POP, POP_FONT } from '../../theme/pop-theme'

/**
 * PORPS "arcade sketchpad" tokens (docs/design/porps-arcade-sketchpad.md).
 * StyleSheet-based so this folder does not depend on global.css edits.
 *
 * Retired: the dusk-violet / night-plate riso palette. These keys stay so call sites compile, but everything now
 * reads the light system — Cloud Canvas, Paper White, Carbon ink, Highlighter Yellow, one Signal Orange.
 */
export const C = {
  /** page + screen ground */
  canvas: '#f2f2f2',
  /** atmospheric tint block */
  skyWash: '#e3f1fe',
  /** cards, rows, sheets */
  paper: '#ffffff',
  /** display + structural ink */
  carbon: '#000000',
  /** body ink */
  graphite: '#232629',
  /** secondary copy */
  slate: '#5c6066',
  /** tertiary, disabled */
  ash: '#989ea4',
  /** dividers, dot grid */
  hairline: '#e6e6e6',
  /** primary brand fill — Sunbeam Yellow */
  highlighter: '#ffc500',
  /** warm callout surface */
  sand: '#e9e4d9',
  /** mid-gray stage band */
  stage: '#788086',
  /** Electric Violet — interactive only */
  violet: '#7700ff',
  /** highlight frame only */
  sunbeam: '#ffc500',
  /** the one loud accent */
  signal: '#ff5e24',
  /** loss / down / errors */
  annotation: '#f34646',
  /** chart line, links, range band */
  signalBlue: '#466cf3',
  /** soft grouped-block wash */
  peach: '#ff8562',
  /** the single dark band */
  ember: '#6c3200',
} as const

/** Pills for anything you press, 28 for cards, 32 for hero panels, 16 for inputs, 8 for pixel-art panels. */
export const R = { sm: 10, md: 16, card: 28, lg: 32, pixel: 8, full: 1600 } as const

/**
 * Fonts (loaded in app/_layout). `pixel` is Jersey 10 — display sizes only (>= 20px); it is unreadable below that.
 * `mono` keeps its old role (labels, chips, table rows) but is Manrope Bold now.
 */
export const F = {
  /** Jersey 10 — prices, countdowns, multipliers, mode names, ranks */
  pixel: POP_FONT.display as string | undefined,
  /** alias kept for older call sites that used the display role for titles */
  display: POP_FONT.display as string | undefined,
  /** labels, chips, table rows */
  ui: POP_FONT.heavy as string | undefined,
  mono: POP_FONT.label as string | undefined,
  body: POP_FONT.body as string | undefined,
  /** heaviest readable weight, for buttons */
  cta: POP_FONT.black as string | undefined,
}

/**
 * Screen palette, backed by features/theme/pop-theme.ts. The names are the old LCD ones so every screen keeps
 * working; each getter reads the CURRENT theme, so read it at render time.
 *   screen=ground · panel=surface · panel2=surface-tint · line=outline · text=ink · dim=ink-muted · ink=on-bright
 *   yellow=sunburst/highlighter · blue=Chart line (Signal Blue, NOT the brand) · green=up/gain (yellow) · red=loss
 * Fills (yellow, green, red, cyan, pink, orange, mint) are FILLS: put L.ink text on them, never use them as text.
 */
export const L = {
  get screen() { return POP.ground },
  get panel() { return POP.surface },
  get panel2() { return POP.surfaceTint },
  get line() { return POP.outline },
  get text() { return POP.ink },
  get dim() { return POP.inkMuted },
  /** text placed on any bright fill */
  ink: POP.onBright,
  /** the brand fill (Sunbeam Yellow) */
  get brand() { return POP.brand },
  get onBrand() { return POP.onBrand },
  /** Sunbeam Yellow */
  get yellow() { return POP.sunburst },
  /** Electric Violet — the interactive voice (links, glyphs, focus). Interactive only. */
  get violet() { return POP.violet },
  /** warm callout surface */
  get sand() { return POP.sand },
  /** mid-gray stage band */
  get stage() { return POP.stage },
  /** Signal Blue — chart lines, links, range bands */
  get blue() { return POP.sky },
  get coral() { return POP.tangerine },
  get cyan() { return POP.mint },
  /** up / gain: yellow, never green */
  get green() { return POP.lime },
  /** loss / down */
  get red() { return POP.ember },
  get pink() { return POP.pink },
  /** LIVE / urgency only — not a generic accent any more */
  get orange() { return POP.tangerine },
  get mint() { return POP.mint },
  /** Cloud Mist atmospheric block */
  get sky() { return POP.mint },
}
