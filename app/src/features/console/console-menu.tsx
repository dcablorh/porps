/** ☰ sheet inside the shell: Bets / Ranks / Me live outside the console. */
import { router } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { Sheet } from '../porps/ui/porps-ui-states'

const ITEMS: { label: string; sub: string; glyph: string; href: '/bets' | '/mode/ranks' | '/settings' }[] = [
  { label: 'My bets', sub: 'Live and settled rounds', glyph: '▲', href: '/bets' },
  { label: 'Ranks', sub: 'Season leaderboard', glyph: '♛', href: '/mode/ranks' },
  { label: 'You', sub: 'Wallet, limits, settings', glyph: '☺', href: '/settings' },
]

export function ConsoleMenu({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text className="font-display text-[30px] leading-none text-lcd-text">Menu</Text>
      <View className="mt-4 gap-2">
        {ITEMS.map((it) => (
          <Pressable
            key={it.href}
            accessibilityRole="button"
            onPress={() => {
              onClose()
              router.push(it.href)
            }}
            className="flex-row items-center gap-3 rounded-[22px] bg-lcd-canvas px-4 py-3.5 active:opacity-75"
          >
            <View className="h-10 w-10 items-center justify-center rounded-[14px] bg-lcd-panel2">
              <Text className="font-display text-[20px] leading-none text-lcd-violet">{it.glyph}</Text>
            </View>
            <View className="flex-1">
              <Text className="font-ui text-[15px] text-lcd-text">{it.label}</Text>
              <Text className="font-body text-[11px] text-lcd-dim">{it.sub}</Text>
            </View>
            <Text className="font-ui text-[18px] text-lcd-dim">›</Text>
          </Pressable>
        ))}
      </View>
    </Sheet>
  )
}
