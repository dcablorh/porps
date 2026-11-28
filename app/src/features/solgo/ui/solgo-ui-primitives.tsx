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
      className={`font-mono text-[12px] leading-none tracking-[0.05em] ${dark ? 'text-bone-white' : 'text-ink-black'}`}
    >
      {children}
    </Text>
  )
}

/** Spec #1: solid offset plate behind a bone card (ink or magenta). */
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
      {variant !== 'none' ? (
        <View
          className={`absolute inset-0 rounded-md ${variant === 'ink' ? 'bg-ink-black' : 'bg-magenta-punch'}`}
          style={{ transform: [{ translateX: 4 }, { translateY: 4 }] }}
        />
      ) : null}
      <View className="rounded-md border-2 border-ink-black bg-bone-white p-[14px]">{children}</View>
    </View>
  )
}

/** Spec #18: balance chip with the yellow "P" coin. */
export function BalanceChip({ amount }: { amount: string }) {
  return (
    <View className="h-10 flex-row items-center gap-2 rounded-full border-2 border-ink-black bg-bone-white pl-1.5 pr-3.5">
      <View className="h-[26px] w-[26px] items-center justify-center rounded-full border-2 border-ink-black bg-hi-vis-yellow">
        <Text className="font-mono text-[12px] font-bold text-ink-black">P</Text>
      </View>
      <Text className="font-mono text-[13px] font-bold text-ink-black" style={tabular}>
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
  const color = tone === 'up' ? 'text-matcha-ink' : tone === 'down' ? 'text-red-ink' : 'text-ink-black'
  return (
    <View
      className={`flex-1 rounded-md border-2 border-ink-black p-[10px] ${highlight ? 'bg-hi-vis-yellow' : 'bg-bone-white'}`}
    >
      <Text className="font-mono text-[11px] tracking-[0.06em] text-ink-black">{label}</Text>
      <Text className={`mt-1 font-display text-[28px] font-black leading-none ${color}`} style={tabular}>
        {value}
      </Text>
    </View>
  )
}

/** Spec #5: segmented control on the violet stage. */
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
    <View className="flex-row gap-1 rounded-full border-2 border-ink-black bg-ink-black/20 p-1">
      {items.map((it) => {
        const on = it.id === value
        return (
          <Pressable
            key={it.id}
            onPress={() => onChange(it.id)}
            accessibilityRole="tab"
            accessibilityLabel={it.label}
            accessibilityState={{ selected: on }}
            className={`h-11 flex-1 items-center justify-center rounded-full ${on ? 'border-2 border-ink-black bg-hi-vis-yellow' : ''}`}
          >
            <Text
              className={`font-mono text-[13px] font-bold tracking-[0.06em] ${on ? 'text-ink-black' : 'text-bone-white'}`}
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
      className={`h-11 w-11 items-center justify-center rounded-full border-[5px] ${
        accent === 'ink' ? 'border-ink-black' : 'border-magenta-punch'
      } ${progress >= 1 ? 'opacity-40' : ''}`}
      accessibilityLabel={`${m} minutes ${s} seconds left`}
    >
      <Text className="font-mono text-[10px] font-bold text-ink-black" style={tabular}>
        {secondsLeft > 0 ? `${m}:${String(s).padStart(2, '0')}` : '0:00'}
      </Text>
    </View>
  )
}

/** Status pill on live rows (WINNING / LOSING / IN BAND / SETTLING…). */
export function StatusPill({ label, tone }: { label: string; tone: 'win' | 'lose' | 'band' | 'neutral' }) {
  const bg = {
    win: 'bg-matcha-cream',
    lose: 'bg-firecracker-red',
    band: 'bg-hi-vis-yellow',
    neutral: 'bg-paper-shade',
  }[tone]
  const fg = tone === 'lose' ? 'text-bone-white' : 'text-ink-black'
  return (
    <View className={`rounded-full border-2 border-ink-black px-3 py-1.5 ${bg}`}>
      <Text className={`font-mono text-[11px] font-bold tracking-[0.08em] ${fg}`}>{label}</Text>
    </View>
  )
}

/** Avatar for settled rows: ▲ / ▼ / multiplier. */
export function ResultAvatar({ glyph, tone }: { glyph: string; tone: 'up' | 'down' | 'lucky' | 'neutral' }) {
  const bg = {
    up: 'bg-matcha-cream',
    down: 'bg-firecracker-red',
    lucky: 'bg-bubblegum-pink',
    neutral: 'bg-paper-shade',
  }[tone]
  return (
    <View className={`h-11 w-11 items-center justify-center rounded-full border-2 border-ink-black ${bg}`}>
      <Text className={`font-ui text-[14px] font-extrabold ${tone === 'down' ? 'text-bone-white' : 'text-ink-black'}`}>
        {glyph}
      </Text>
    </View>
  )
}

export { tabular }
