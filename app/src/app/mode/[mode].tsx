import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { isSolgoMode, ModeRouter } from '../../features/solgo/modes'

/** /mode/lucky · /mode/moonshot · /mode/arcade · /mode/ranks */
export default function ModeRoute() {
  const { mode } = useLocalSearchParams<{ mode: string }>()
  const insets = useSafeAreaInsets()
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'))
  return (
    <View className="flex-1 bg-dusk-violet" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {isSolgoMode(mode) ? (
        <ModeRouter mode={mode} onBack={back} />
      ) : (
        <Text className="m-8 font-mono text-[14px] text-bone-white">Unknown mode “{String(mode)}”.</Text>
      )}
      <StatusBar style="light" />
    </View>
  )
}
