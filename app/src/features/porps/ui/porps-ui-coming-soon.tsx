/**
 * Locked mode card — shown only when a FEATURES flag is off, or when the on-chain config is paused.
 * Dashed hairline on paper: it reads as "not yet", never as an error.
 */
import { Text, View } from 'react-native'

export function ComingSoonCard({
  title,
  tag = 'On-chain soon',
  full = false,
}: {
  title: string
  tag?: string
  full?: boolean
}) {
  return (
    <View
      accessibilityState={{ disabled: true }}
      accessibilityLabel={`${title}, ${tag.toLowerCase()}`}
      className={`overflow-hidden rounded-[24px] border-[1.5px] border-dashed border-lcd-line bg-lcd-panel2 p-3.5 ${
        full ? 'w-full' : 'min-h-[104px] grow basis-[45%]'
      }`}
    >
      <Text className="font-mono text-[10px] uppercase tracking-[0.08em] text-lcd-dim">{tag}</Text>
      <Text
        className="mt-2 font-display text-[20px] uppercase leading-none text-lcd-dim"
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {title}
      </Text>
      <View className="mt-auto flex-row items-center gap-1.5 pt-2">
        <View className="h-1.5 w-1.5 rounded-full bg-lcd-dim opacity-50" />
        <Text className="font-body text-[10px] text-lcd-dim opacity-70">locked</Text>
      </View>
    </View>
  )
}
