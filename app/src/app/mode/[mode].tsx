import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { Platform, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { isEnabled } from '../../config/features'
import { isSolgoMode, MODE_LIST, ModeRouter } from '../../features/solgo/modes'
import { SolgoWebHome } from '../../features/solgo/web/solgo-web-home'
import { ComingSoonCard } from '../../features/solgo/ui/solgo-ui-coming-soon'

/** /mode/lucky · /mode/moonshot · /mode/arcade · /mode/ranks */
export default function ModeRoute() {
  const { mode } = useLocalSearchParams<{ mode: string }>()
  const insets = useSafeAreaInsets()
  if (Platform.OS === 'web') return <SolgoWebHome /> // wallet modes need Android; see the web landing
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'))
  return (
    <View className="flex-1 bg-dusk-violet" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {isSolgoMode(mode) && !isEnabled(mode) ? (
        <View className="p-4">
          <ComingSoonCard full title={MODE_LIST.find((m) => m.key === mode)?.title ?? mode} />
        </View>
      ) : isSolgoMode(mode) ? (
        <ModeRouter mode={mode} onBack={back} />
      ) : (
        <Text className="m-8 font-mono text-[14px] text-bone-white">Unknown mode “{String(mode)}”.</Text>
      )}
      <StatusBar style="light" />
    </View>
  )
}
