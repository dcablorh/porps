/** Home console mode picker (spec #10 ModeCard, simplified until the final designs land). */
import { Link } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { MODE_LIST } from '../modes'

export function ModeGrid() {
  return (
    <View className="mb-6 w-full max-w-sm flex-row flex-wrap gap-3">
      {MODE_LIST.map((m) => (
        <Link key={m.key} href={`/mode/${m.key}`} asChild>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${m.title}. ${m.blurb}`}
            className="min-h-[96px] grow basis-[45%] rounded-md border-2 border-ink-black bg-bone-white p-3 active:bg-hi-vis-yellow"
          >
            <Text className="font-display text-[18px] font-black uppercase leading-none text-ink-black">{m.title}</Text>
            <Text className="mt-1 font-ui text-[13px] leading-tight text-ink-black/70">{m.blurb}</Text>
            <Text className="mt-2 font-mono text-[10px] tracking-[0.08em] text-ink-black/60">
              {m.staked ? 'PLAY · WALLET' : 'FREE'}
            </Text>
          </Pressable>
        </Link>
      ))}
    </View>
  )
}
