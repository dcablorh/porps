import { StatusBar } from 'expo-status-bar'
import { ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { PipsFeature } from '../features/pips/pips-feature'

export default function App() {
  const insets = useSafeAreaInsets()

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <PipsFeature />
      </ScrollView>
      <StatusBar style="light" />
    </View>
  )
}
