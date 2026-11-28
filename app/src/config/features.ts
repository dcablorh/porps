/**
 * App-side feature map (design spec §20). Everything is on by default. The only
 * on-chain switch is the global `config.paused` (spec §25), handled separately.
 * Override for a demo fallback: EXPO_PUBLIC_FEATURES="lucky:false,moonshot:false"
 */
const DEFAULTS = { updown: true, range: true, lucky: true, moonshot: true, arcade: true, ranks: true }
export type Feature = keyof typeof DEFAULTS

function parse(raw: string | undefined): Partial<Record<Feature, boolean>> {
  const out: Partial<Record<Feature, boolean>> = {}
  for (const part of (raw ?? '').split(',')) {
    const [k, v] = part.split(':').map((s) => s?.trim())
    if (k && k in DEFAULTS && v) out[k as Feature] = v !== 'false' && v !== '0'
  }
  return out
}

export const FEATURES: Readonly<Record<Feature, boolean>> = Object.freeze({
  ...DEFAULTS,
  ...parse(process.env.EXPO_PUBLIC_FEATURES),
})

export const isEnabled = (f: string): boolean => (f in FEATURES ? FEATURES[f as Feature] : true)
