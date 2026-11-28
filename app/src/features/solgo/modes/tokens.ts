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

export const R = { md: 6, full: 100 } as const

/**
 * Display fonts from the design (Big Shoulders / DM Sans / JetBrains Mono) are not bundled yet;
 * until @expo-google-fonts is added these resolve to the system face. Swap here.
 */
export const F = {
  display: undefined as string | undefined,
  ui: undefined as string | undefined,
  mono: 'monospace' as string | undefined,
}
