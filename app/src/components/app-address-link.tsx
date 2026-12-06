import * as Clipboard from 'expo-clipboard'
import { openURL } from 'expo-linking'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useNetwork } from '../features/network/use-network'
import { ellipsify } from '../utils/ellipsify'

/**
 * Address chip: a paper pill with the short address, plus copy and explorer affordances.
 * Tapping the address copies it too; the chips invert to Highlighter for the moment it copies.
 */
export function AppAddressLink({ address, label }: { address: string; label: string }) {
  const { getExplorerUrl } = useNetwork()
  const [copied, setCopied] = useState(false)

  async function copy() {
    await Clipboard.setStringAsync(address)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <View className="flex-row items-center gap-1.5">
      <Pressable
        onPress={() => void copy()}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${address}. Copy.`}
        className="flex-row items-center gap-1.5 rounded-full bg-lcd-panel px-3 py-1.5 active:opacity-75"
      >
        <Text className="font-mono text-[10px] uppercase tracking-[0.07em] text-lcd-dim">{label}</Text>
        <Text className="font-mono text-[11px] text-lcd-text">{ellipsify(address)}</Text>
      </Pressable>
      <Pressable
        onPress={() => void openURL(getExplorerUrl(`address/${address}`))}
        hitSlop={8}
        accessibilityRole="link"
        accessibilityLabel="Open in explorer"
        className="h-8 w-8 items-center justify-center rounded-full bg-lcd-panel2"
      >
        <Text className="text-[12px]">↗</Text>
      </Pressable>
      <Pressable
        onPress={() => void copy()}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={copied ? 'Copied' : 'Copy address'}
        className={`h-8 w-8 items-center justify-center rounded-full ${copied ? 'bg-lcd-yellow' : 'bg-lcd-panel2'}`}
      >
        <Text className="font-mono text-[10px] text-lcd-ink">{copied ? '✓' : '⧉'}</Text>
      </Pressable>
    </View>
  )
}
