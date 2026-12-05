import { POP, POP_FONT } from '../../theme/pop-theme'

/** Flying Papers v2 tokens (from solgo-design/tokens.json). StyleSheet-based so this folder does not depend on global.css edits. */
export const C = {
  duskViolet: '#8584bd',
  hiVisYellow: '#f4ed36',
  butteryYellow: '#f9cc73',
  lilacShadow: '#61609a',
  bubblegumPink: '#f8c1ba',
  matchaCream: '#b5c995',
  magentaPunch: '#ac4f98',
  firecrackerRed: '#c94245',
  boneWhite: '#f9f5f2',
  inkBlack: '#1a1a1a',
  nightPlate: '#2a2950',
  nightPlate2: '#3a3970',
  paperShade: '#ece6e0',
  matchaInk: '#3f5a1e',
  redInk: '#9e2a2e',
} as const

/** Pop Trade radii: nothing under 16. */
export const R = { md: 16, card: 28, lg: 40, full: 1600 } as const

/** Pop Trade fonts (loaded in app/_layout): Bowlby One for display, Nunito for everything else. */
export const F = {
  display: POP_FONT.display as string | undefined,
  ui: POP_FONT.heavy as string | undefined,
  /** labels and numbers: Nunito Black (the old mono role) */
  mono: POP_FONT.label as string | undefined,
  body: POP_FONT.body as string | undefined,
}

/**
 * Screen palette, now backed by the Pop Trade tokens (features/theme/pop-theme.ts). The names are the old LCD ones so
 * every screen keeps working; each getter reads the CURRENT theme (Daylight or Night), so read it at render time.
 *   screen=ground · panel=surface · panel2=surface-tint · line=outline · text=ink · dim=ink-muted · ink=on-bright
 *   yellow=sunburst · blue=brand · green=lime · red=ember · cyan=sky · coral/orange=tangerine
 * Rainbow fills (yellow, green, red, cyan, pink, orange, mint) are FILLS: put L.ink text on them, never use them as text.
 */
export const L = {
  get screen() { return POP.ground },
  get panel() { return POP.surface },
  get panel2() { return POP.surfaceTint },
  get line() { return POP.outline },
  get text() { return POP.ink },
  get dim() { return POP.inkMuted },
  ink: '#1c1c1c',
  get brand() { return POP.brand },
  get onBrand() { return POP.onBrand },
  get yellow() { return POP.sunburst },
  get blue() { return POP.brand },
  get coral() { return POP.tangerine },
  get cyan() { return POP.sky },
  get green() { return POP.lime },
  get red() { return POP.ember },
  get pink() { return POP.pink },
  get orange() { return POP.tangerine },
  get mint() { return POP.mint },
}

/** 2px hand-cut outline used on every card, chip and button. */
export const outline = () => ({ borderWidth: 2, borderColor: POP.outline })
