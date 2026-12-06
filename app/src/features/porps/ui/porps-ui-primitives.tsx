/**
 * Extra presentational primitives for the "arcade sketchpad" system.
 *
 * The base set (Tag, Plate, Card, Pill, Segmented, BalanceChip, Display, TopBar, Stage) lives in
 * modes/ui.tsx — it is re-exported here so the old import paths keep working and there is only ONE card,
 * one plate and one segmented control in the app. What stays local is what only these screens use.
 */
import { Pressable, Text, View } from 'react-native'
import { CARD_SHADOW } from '../../theme/pop-theme'

export { Tag, Plate, Card, Display, Pill, Segmented, BalanceChip } from '../modes/ui'

const tabular = { fontVariant: ['tabular-nums' as const] }

/** Stat card. `highlight` turns the whole card Highlighter Yellow — one per screen at most. */
export function StatCard({
  label,
  value,
  tone = 'plain',
  highlight = false,
}: {
  label: string
  value: string
  tone?: 'plain' | 'up' | 'down'
  highlight?: boolean
}) {
  const color = tone === 'down' ? 'text-lcd-red' : 'text-lcd-text'
  return (
    <View
      className={`flex-1 rounded-[24px] p-3.5 ${highlight ? 'bg-lcd-yellow' : 'bg-lcd-panel'}`}
      style={highlight ? undefined : CARD_SHADOW}
    >
      <Text
        className={`font-mono text-[10px] uppercase tracking-[0.09em] ${highlight ? 'text-lcd-ink' : 'text-lcd-dim'}`}
      >
        {label}
      </Text>
      <Text
        className={`mt-1 font-display text-[30px] leading-none ${highlight ? 'text-lcd-ink' : color}`}
        style={tabular}
      >
        {value}
      </Text>
    </View>
  )
}

/** Countdown: pixel digits in a hairline ring; the ring fades out once the round closes. */
export function CountdownBadge({
  secondsLeft,
  progress,
  accent = 'ink',
}: {
  secondsLeft: number
  progress: number
  accent?: 'ink' | 'magenta'
}) {
  const m = Math.floor(Math.max(0, secondsLeft) / 60)
  const s = Math.max(0, secondsLeft) % 60
  const hot = accent === 'magenta'
  return (
    <View
      className={`h-12 w-12 items-center justify-center rounded-full ${hot ? 'bg-lcd-yellow' : 'bg-lcd-panel'}`}
      style={hot ? undefined : CARD_SHADOW}
      accessibilityLabel={`${m} minutes ${s} seconds left`}
    >
      <Text
        className={`font-display text-[20px] leading-none ${progress >= 1 ? 'text-lcd-dim' : 'text-lcd-text'}`}
        style={tabular}
      >
        {secondsLeft > 0 ? `${m}:${String(s).padStart(2, '0')}` : '0:00'}
      </Text>
    </View>
  )
}

/** Status pill. Win = Highlighter, lose = Annotation Red, band = Cloud Mist, neutral = recessed paper. */
export function StatusPill({ label, tone }: { label: string; tone: 'win' | 'lose' | 'band' | 'neutral' }) {
  const bg = {
    win: 'bg-lcd-yellow',
    lose: 'bg-lcd-red',
    band: 'bg-lcd-mint',
    neutral: 'bg-lcd-panel2',
  }[tone]
  const fg = tone === 'neutral' ? 'text-lcd-dim' : tone === 'lose' ? 'text-white' : 'text-lcd-ink'
  return (
    <View className={`rounded-full px-3 py-1 ${bg}`}>
      <Text className={`font-mono text-[10px] uppercase tracking-[0.08em] ${fg}`}>{label}</Text>
    </View>
  )
}

/** Settled-row avatar: a rounded square, not a circle — circles are reserved for keys. */
export function ResultAvatar({ glyph, tone }: { glyph: string; tone: 'up' | 'down' | 'lucky' | 'neutral' }) {
  const bg = {
    up: 'bg-lcd-yellow',
    down: 'bg-lcd-red',
    lucky: 'bg-lcd-pink',
    neutral: 'bg-lcd-panel2',
  }[tone]
  const fg = tone === 'down' ? 'text-white' : tone === 'neutral' ? 'text-lcd-text' : 'text-lcd-ink'
  return (
    <View className={`h-10 w-10 items-center justify-center rounded-[14px] ${bg}`}>
      <Text className={`font-display text-[20px] leading-none ${fg}`}>{glyph}</Text>
    </View>
  )
}

/**
 * The decisive action pair: a Highlighter Yellow pill with a Carbon companion. They always appear together and are
 * never restyled — this is the signature device from the design bible.
 */
export function ActionPair({
  primary,
  secondary,
  onPrimary,
  onSecondary,
  disabled = false,
  primaryWidth = 2,
}: {
  primary: string
  secondary?: string
  onPrimary: () => void
  onSecondary?: () => void
  disabled?: boolean
  primaryWidth?: number
}) {
  return (
    <View className="flex-row gap-2.5">
      <Pressable
        onPress={onPrimary}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        className={`h-[58px] items-center justify-center rounded-full ${disabled ? 'bg-lcd-panel2' : 'bg-lcd-yellow'}`}
        style={{ flex: primaryWidth }}
      >
        <Text className={`font-ui text-[16px] ${disabled ? 'text-lcd-dim' : 'text-lcd-ink'}`}>{primary}</Text>
      </Pressable>
      {secondary ? (
        <Pressable
          onPress={onSecondary}
          accessibilityRole="button"
          className="h-[58px] flex-1 items-center justify-center rounded-full bg-lcd-text"
        >
          <Text className="font-ui text-[16px] text-lcd-panel">{secondary}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

export { tabular }
