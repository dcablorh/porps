/**
 * Home mode picker — the gamified 2×2 tile grid from docs/design/porps-arcade-sketchpad.md (§7 "Home / mode grid").
 *
 * Handheld-shelf treatment: each game is a cartridge. A colour band + a tinted glyph identify the mode (Sunbeam,
 * Violet, Orange, Blue), the tile you played last gets a full Sunbeam wash, and a cartridge notch sits on the top edge
 * so the grid reads like a stack of game carts rather than settings rows.
 */
import { Link } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { isEnabled } from '../../../config/features'
import { CART_COLOR } from '../../console/console-modes'
import { CARD_SHADOW } from '../../theme/pop-theme'
import { MODE_LIST } from '../modes'
import { ComingSoonCard } from './porps-ui-coming-soon'

/** Flat 8-bit-ish glyph per mode — no icon library. */
const GLYPH: Record<string, string> = { lucky: '◎', moonshot: '☾', arcade: '▦', ranks: '♛' }

/** paused = config.paused on-chain: staked modes are hatched, Arcade/Ranks stay open. */
export function ModeGrid({ paused = false, lastPlayed }: { paused?: boolean; lastPlayed?: string }) {
  return (
    <View className="mb-6 w-full max-w-sm flex-row flex-wrap gap-2.5">
      {MODE_LIST.map((m) => {
        if (!isEnabled(m.key) || (paused && m.staked)) {
          return <ComingSoonCard key={m.key} title={m.title} tag={paused && m.staked ? 'PAUSED' : undefined} />
        }
        const cart = CART_COLOR[m.key as keyof typeof CART_COLOR] ?? '#ffc500'
        const isLast = lastPlayed === m.key
        return (
          <Link key={m.key} href={`/mode/${m.key}`} asChild>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${m.title}. ${m.blurb}`}
              className={`min-h-[108px] grow basis-[45%] overflow-hidden rounded-[24px] active:opacity-80 ${
                isLast ? 'bg-lcd-yellow' : 'bg-lcd-panel'
              }`}
              style={isLast ? undefined : CARD_SHADOW}
            >
              {/* cartridge colour band — the shelf signal */}
              <View style={{ height: 6, backgroundColor: isLast ? '#312f27' : cart }} />
              <View className="p-3.5">
                <Text
                  className="font-display text-[20px] leading-none"
                  style={{ color: isLast ? '#312f27' : cart }}
                >
                  {GLYPH[m.key] ?? '▦'}
                </Text>
                <Text
                  className={`mt-2 font-display text-[20px] uppercase leading-none ${isLast ? 'text-lcd-ink' : 'text-lcd-text'}`}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {m.title}
                </Text>
                <Text
                  className={`mt-1 font-body text-[11px] leading-tight ${
                    isLast ? 'text-lcd-ink opacity-70' : 'text-lcd-dim'
                  }`}
                  numberOfLines={1}
                >
                  {m.blurb}
                </Text>
                <Text
                  className={`mt-2 font-mono text-[9px] uppercase tracking-[0.08em] ${
                    isLast ? 'text-lcd-ink opacity-60' : 'text-lcd-dim'
                  }`}
                >
                  {m.staked ? 'play · wallet' : 'free'}
                </Text>
              </View>
            </Pressable>
          </Link>
        )
      })}
    </View>
  )
}

/**
 * The gamified strip above the price: level chip, XP bar, streak. This is the only place a level is shown besides
 * Settings, so it stays quiet — one yellow pill, one bar, one streak chip.
 */
export function LevelStrip({ level, xp, streak }: { level: number; xp: number; streak: number }) {
  const pct = Math.max(0, Math.min(1, xp))
  return (
    <View className="w-full max-w-sm flex-row items-center gap-2.5">
      <View className="rounded-full bg-lcd-yellow px-3 py-1.5">
        <Text className="font-display text-[18px] leading-none text-lcd-ink">LVL {level}</Text>
      </View>
      <View className="h-2.5 flex-1 overflow-hidden rounded-full bg-lcd-panel2">
        <View className="h-full rounded-full bg-lcd-yellow" style={{ width: `${Math.round(pct * 100)}%` }} />
      </View>
      <View className="flex-row items-center gap-1 rounded-full bg-lcd-text px-2.5 py-1.5">
        <Text className="text-[12px]">🔥</Text>
        <Text className="font-display text-[17px] leading-none text-lcd-panel">{streak}</Text>
      </View>
    </View>
  )
}

/** Daily quest row: peach wash only while it is live, hairline once claimed. */
export function QuestCard({
  label,
  progress,
  goal,
  claimed = false,
}: {
  label: string
  progress: number
  goal: number
  claimed?: boolean
}) {
  const pct = Math.max(0, Math.min(1, goal > 0 ? progress / goal : 0))
  return (
    <View
      className={`w-full max-w-sm flex-row items-center gap-3 rounded-[22px] p-3.5 ${claimed ? 'bg-lcd-panel2' : 'bg-lcd-panel'}`}
      style={claimed ? undefined : CARD_SHADOW}
    >
      <Text className="text-[16px]">🎯</Text>
      <View className="flex-1">
        <Text className="font-ui text-[12px] text-lcd-text">{label}</Text>
        <View className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-lcd-panel2">
          <View className="h-full rounded-full bg-lcd-orange" style={{ width: `${Math.round(pct * 100)}%` }} />
        </View>
      </View>
      <View className={`rounded-full px-2.5 py-1 ${claimed ? 'bg-lcd-panel' : 'bg-lcd-yellow'}`}>
        <Text className={`font-mono text-[11px] ${claimed ? 'text-lcd-dim' : 'text-lcd-ink'}`}>
          {claimed ? '✓' : `${Math.min(progress, goal)}/${goal}`}
        </Text>
      </View>
    </View>
  )
}
