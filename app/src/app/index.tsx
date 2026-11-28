import { StatusBar } from 'expo-status-bar'
import { View } from 'react-native'
import { SolgoFeature } from '../features/solgo/solgo-feature'

// Safe-area insets (spec §30) are applied inside SolgoFeature's ScrollView.
export default function App() {
  return (
    <View className="flex-1 bg-dusk-violet">
      <SolgoFeature />
      <StatusBar style="light" />
    </View>
  )
}
