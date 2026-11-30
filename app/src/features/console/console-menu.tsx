/** ☰ sheet inside the shell (console-spec §6): Bets / Ranks / Me / Settings live outside it. */
import { router } from 'expo-router'
import { Pressable, Text } from 'react-native'
import { Sheet } from '../solgo/ui/solgo-ui-states'

const ITEMS: { label: string; href: '/bets' | '/mode/ranks' | '/settings' }[] = [
  { label: 'MY BETS', href: '/bets' },
  { label: 'RANKS', href: '/mode/ranks' },
  { label: 'ME · WALLET & SETTINGS', href: '/settings' },
]

export function ConsoleMenu({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text className="font-mono text-[11px] font-bold tracking-[0.12em] text-lcd-dim">SOLGO · MENU</Text>
      {ITEMS.map((it) => (
        <Pressable
          key={it.href}
          accessibilityRole="button"
          onPress={() => {
            onClose()
            router.push(it.href)
          }}
          className="mt-3 h-14 flex-row items-center justify-between rounded-2xl bg-lcd-panel2 px-5 active:translate-y-0.5"
        >
          <Text className="font-mono text-[15px] font-bold tracking-[0.06em] text-lcd-text">{it.label}</Text>
          <Text className="font-mono text-[16px] text-lcd-yellow">›</Text>
        </Pressable>
      ))}
    </Sheet>
  )
}
