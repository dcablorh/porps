/** Segmented cluster picker. Selected segment is a Highlighter pill with Carbon text; live clusters get an orange dot. */
import { Pressable, Text, View } from 'react-native'
import { useNetwork } from './use-network'

export function NetworkUiSelect() {
  const { networks, selectedNetwork, setSelectedNetwork } = useNetwork()
  if (networks.length < 2) return null
  return (
    <View className="flex-row gap-1 rounded-full bg-lcd-panel2 p-1">
      {networks.map((network) => {
        const isSelected = selectedNetwork?.id === network.id
        const isLocal = /local/i.test(network.label)
        return (
          <Pressable
            key={network.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            onPress={() => setSelectedNetwork(network)}
            className={`flex-row items-center gap-1.5 rounded-full px-4 py-2 ${isSelected ? 'bg-lcd-yellow' : ''}`}
          >
            <View
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: isSelected ? '#312f27' : isLocal ? '#b1afa7' : '#ff5e24' }}
            />
            <Text
              className={`font-mono text-[11px] uppercase tracking-[0.05em] ${
                isSelected ? 'text-lcd-ink' : 'text-lcd-dim'
              }`}
            >
              {network.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
