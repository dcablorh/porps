/** ☰ sheet inside the shell (console-spec §6): Bets / Ranks / Me / Settings live outside it. */
import { router } from 'expo-router'
import { Pressable, Text } from 'react-native'
import { Sheet } from '../porps/ui/porps-ui-states'

const ITEMS: { label: string; href: '/bets' | '/mode/ranks' | '/settings' }[] = [
  { label: 'MY BETS', href: '/bets' },
  { label: 'RANKS', href: '/mode/ranks' },
  { label: 'ME · WALLET & SETTINGS', href: '/settings' },
]

export function ConsoleMenu({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text className="font-mono text-[11px] font-bold tracking-[0.12em] text-lcd-dim">PORPS · MENU</Text>
      {ITEMS.map((it) => (
        <Pressable
          key={it.href}
          accessibilityRole="button"
          onPress={() => {
            onClose()
            router.push(it.href)
          }}
          className="mt-3 h-14 flex-row items-center justify-between rounded-full bg-lcd-panel px-6 border-2 border-lcd-line border-b-[5px] border-b-[#1c1c1c] active:translate-y-[3px] active:border-b-2"
        >
          <Text className="font-mono text-[15px] font-bold tracking-[0.06em] text-lcd-text">{it.label}</Text>
          <Text className="font-mono text-[16px] text-lcd-blue">›</Text>
        </Pressable>
      ))}
    </Sheet>
  )
}
