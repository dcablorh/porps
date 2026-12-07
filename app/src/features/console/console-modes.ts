/** A value the stake wheel or the game list can hold. */
export interface DialItem<T> {
  value: T
  label: string
}

/** The two call keys' state: which side is latched (Up/Down, Moonshot) or what a momentary press fires. */
export type LeverPos = 'up' | 'neutral' | 'down'
export type LeverFire = Exclude<LeverPos, 'neutral'>

export type ConsoleModeKey = 'updown' | 'range' | 'lucky' | 'moonshot' | 'arcade'

/** ModeDial order (console-spec §4.2). */
export const CONSOLE_MODES: (DialItem<ConsoleModeKey> & { title: string })[] = [
  { value: 'updown', label: 'UP/DN', title: 'UP / DOWN' },
  { value: 'range', label: 'RANGE', title: 'RANGE' },
  { value: 'lucky', label: 'LUCKY', title: 'LUCKY' },
  { value: 'moonshot', label: 'MOON', title: 'MOONSHOT' },
  { value: 'arcade', label: 'ARCADE', title: 'ARCADE' },
]

/**
 * Cartridge colours: one hue per game, the way a handheld shelf reads. They stay inside the palette (Sunbeam,
 * Electric Violet, Signal Orange, Signal Blue, Peach) and are used as a label band + glyph tint — never as body text,
 * never as a full screen fill. This is what makes the home screen colourful without becoming noisy.
 */
export const CART_COLOR: Record<ConsoleModeKey, string> = {
  updown: '#ffc500',
  range: '#7700ff',
  lucky: '#ff5e24',
  moonshot: '#466cf3',
  arcade: '#ff8562',
}

/** Every mode that has a cartridge colour, including the board. */
export type CartMode = ConsoleModeKey | 'ranks' | 'updown' | 'range'
export const cartColor = (mode: string): string =>
  (CART_COLOR as Record<string, string>)[mode] ?? (mode === 'ranks' ? '#312f27' : '#ffc500')

export const isConsoleMode = (v: unknown): v is ConsoleModeKey => typeof v === 'string' && CONSOLE_MODES.some((m) => m.value === v)

/** StakeDial detents: 10/25/50/100/250 PLAY = 0.01–0.25 devnet SOL (spec §4.1). */
export const STAKE_ITEMS: DialItem<number>[] = [10, 25, 50, 100, 250].map((v) => ({ value: v, label: String(v) }))

export const DEFAULT_STAKE: Record<ConsoleModeKey, number> = { updown: 50, range: 25, lucky: 25, moonshot: 25, arcade: 0 }
/** Lucky plays the 25 PLAY chip only (pays 125 at 5x); no re-spin fee. */
export const LUCKY_FIXED_STAKE = 25
/** ≈ 0.00001 SOL fee buffer, in lamports. */
export const FEE_BUFFER_LAMPORTS = 10_000
