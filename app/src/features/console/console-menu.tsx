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
      <Text className="font-mono text-[11px] font-bold tracking-[0.06em] text-ink-black">SOLGO · MENU</Text>
      {ITEMS.map((it) => (
        <Pressable
          key={it.href}
          accessibilityRole="button"
          onPress={() => {
            onClose()
            router.push(it.href)
          }}
          className="mt-3 h-14 items-center justify-center rounded-full border-[3px] border-ink-black bg-bone-white active:bg-hi-vis-yellow"
        >
          <Text className="font-display text-[20px] font-black uppercase text-ink-black">{it.label}</Text>
        </Pressable>
      ))}
    </Sheet>
  )
}
