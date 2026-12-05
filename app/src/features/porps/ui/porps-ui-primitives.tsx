/**
 * Small presentational primitives from the SOLGO design spec
 * (/workspace/solgo-design/component-spec.md). Pure props in, no data access,
 * so the final designs can replace them file-by-file.
 */
import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'

const tabular = { fontVariant: ['tabular-nums' as const] }

/** Mono Label Tag: stamped micro label. */
export function Tag({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <Text
      className={`font-mono text-[12px] leading-none tracking-[0.05em] ${dark ? 'text-lcd-text' : 'text-lcd-text'}`}
    >
      {children}
    </Text>
  )
}

/** Spec #1: an LCD panel card (magenta variant adds a pink accent edge). */
export function Plate({
  children,
  variant = 'ink',
  className = '',
}: {
  children: ReactNode
  variant?: 'ink' | 'magenta' | 'none'
  className?: string
}) {
  return (
    <View className={`relative ${className}`}>
      {/* LCD panel; the old offset plate is now a thin accent edge (magenta → pink) */}
      <View className={`rounded-[28px] border-2 border-lcd-line p-5 ${variant === 'magenta' ? 'bg-lcd-panel2' : 'bg-lcd-panel'}`}>{children}</View>
    </View>
  )
}

/** Spec #18: balance chip with the yellow "P" coin. */
export function BalanceChip({ amount }: { amount: string }) {
  return (
    <View className="h-10 flex-row items-center gap-2 rounded-full border-2 border-lcd-line bg-lcd-panel pl-1.5 pr-3.5">
      <View className="h-[26px] w-[26px] items-center justify-center rounded-full border-2 border-lcd-line bg-lcd-yellow">
        <Text className="font-mono text-[12px] font-bold text-lcd-ink">P</Text>
      </View>
      <Text className="font-mono text-[13px] font-bold text-lcd-text" style={tabular}>
        {amount}
      </Text>
    </View>
  )
}

/** Stat card (Today P/L, Win rate, Streak). */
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
  const color = tone === 'up' ? 'text-lcd-text' : tone === 'down' ? 'text-lcd-red' : 'text-lcd-text'
  return (
    <View
      className={`flex-1 rounded-[20px] border-2 border-lcd-line p-3 ${highlight ? 'bg-lcd-yellow' : 'bg-lcd-panel'}`}
    >
      <Text className={`font-mono text-[11px] tracking-[0.06em] ${highlight ? 'text-lcd-ink' : 'text-lcd-dim'}`}>{label}</Text>
      <Text className={`mt-1 font-display text-[28px] leading-none ${highlight ? 'text-lcd-ink' : color}`} style={tabular}>
        {value}
      </Text>
    </View>
  )
}

/** Spec #5: segmented control on the LCD screen. */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
}) {
  return (
    <View className="flex-row gap-1 rounded-full border-2 border-lcd-line bg-lcd-panel2 p-1">
      {items.map((it) => {
        const on = it.id === value
        return (
          <Pressable
            key={it.id}
            onPress={() => onChange(it.id)}
            accessibilityRole="tab"
            accessibilityLabel={it.label}
            accessibilityState={{ selected: on }}
            className={`h-11 flex-1 items-center justify-center rounded-full ${on ? 'border-2 border-lcd-line bg-lcd-blue' : ''}`}
          >
            <Text
              className={`font-mono text-[13px] font-bold tracking-[0.06em] ${on ? 'text-on-brand' : 'text-lcd-text'}`}
            >
              {it.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Spec #9 (small variant): 44dp countdown badge. Plain ring until react-native-svg lands with the finals. */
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
  return (
    <View
      className={`h-11 w-11 items-center justify-center rounded-full border-2 ${
        accent === 'ink' ? 'border-lcd-line' : 'border-lcd-pink'
      } ${progress >= 1 ? 'opacity-40' : ''}`}
      accessibilityLabel={`${m} minutes ${s} seconds left`}
    >
      <Text className="font-mono text-[10px] font-bold text-lcd-text" style={tabular}>
        {secondsLeft > 0 ? `${m}:${String(s).padStart(2, '0')}` : '0:00'}
      </Text>
    </View>
  )
}

/** Status pill on live rows (WINNING / LOSING / IN BAND / SETTLING…). */
export function StatusPill({ label, tone }: { label: string; tone: 'win' | 'lose' | 'band' | 'neutral' }) {
  const bg = {
    win: 'bg-lcd-green',
    lose: 'bg-lcd-red',
    band: 'bg-lcd-yellow',
    neutral: 'bg-lcd-panel2',
  }[tone]
  const fg = tone === 'neutral' ? 'text-lcd-dim' : 'text-lcd-ink'
  return (
    <View className={`rounded-full border-2 border-lcd-line px-3 py-1 ${bg}`}>
      <Text className={`font-mono text-[11px] font-bold tracking-[0.08em] ${fg}`}>{label}</Text>
    </View>
  )
}

/** Avatar for settled rows: ▲ / ▼ / multiplier. */
export function ResultAvatar({ glyph, tone }: { glyph: string; tone: 'up' | 'down' | 'lucky' | 'neutral' }) {
  const bg = {
    up: 'bg-lcd-green',
    down: 'bg-lcd-red',
    lucky: 'bg-lcd-pink',
    neutral: 'bg-lcd-panel2',
  }[tone]
  return (
    <View className={`h-11 w-11 items-center justify-center rounded-full border-2 border-lcd-line ${bg}`}>
      <Text className={`font-ui text-[14px] font-extrabold ${tone === 'neutral' ? 'text-lcd-text' : 'text-lcd-ink'}`}>
        {glyph}
      </Text>
    </View>
  )
}

export { tabular }
