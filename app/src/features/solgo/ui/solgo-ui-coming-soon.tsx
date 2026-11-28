/** Spec §20 ComingSoonModeCard: shown only when a FEATURES flag is off. Also the "PAUSED" hatched treatment (§25). */
import { Text, View } from 'react-native'

export function ComingSoonCard({
  title,
  tag = '🔒 ON-CHAIN SOON',
  full = false,
}: {
  title: string
  tag?: string
  full?: boolean
}) {
  return (
    <View
      accessibilityState={{ disabled: true }}
      accessibilityLabel={`${title}, ${tag.replace('🔒 ', '').toLowerCase()}`}
      className={`overflow-hidden rounded-md border-2 border-dashed border-ink-black bg-paper-shade p-[14px] ${
        full ? 'w-full' : 'min-h-[96px] grow basis-[45%]'
      }`}
    >
      <Text className="font-mono text-[11px] font-bold tracking-[0.06em] text-ink-black">{tag}</Text>
      <Text className="mt-1 font-display text-[24px] font-black uppercase leading-none text-ink-black opacity-55">
        {title}
      </Text>
    </View>
  )
}
