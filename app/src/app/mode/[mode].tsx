import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { consoleOnThisPlatform } from '../../features/console/console-gate'
import { isConsoleMode, type ConsoleModeKey } from '../../features/console/console-modes'
import { isSolgoMode, ModeRouter } from '../../features/solgo/modes'
import { ArcadeScreen } from '../../features/solgo/modes/arcade/arcade-screen'
import { RangeScreen, UpDownScreen } from '../../features/solgo/modes/classic-screens'
import { LuckyScreen } from '../../features/solgo/modes/lucky-screen'
import { MoonshotScreen } from '../../features/solgo/modes/moonshot-screen'
import { SolgoWebHome } from '../../features/solgo/web/solgo-web-home'

const CONSOLE_SCREENS: Record<ConsoleModeKey, () => React.JSX.Element> = {
  updown: UpDownScreen,
  range: RangeScreen,
  lucky: () => <LuckyScreen />,
  moonshot: () => <MoonshotScreen />,
  arcade: () => <ArcadeScreen />,
}

/** /mode/updown · range · lucky · moonshot · arcade render inside the console (see _layout); /mode/ranks outside. */
export default function ModeRoute() {
  const { mode } = useLocalSearchParams<{ mode: string }>()
  const insets = useSafeAreaInsets()
  if (!consoleOnThisPlatform) return <SolgoWebHome /> // wallet modes need Android; see the web landing
  if (isConsoleMode(mode)) {
    const Screen = CONSOLE_SCREENS[mode]
    return <Screen key={mode} />
  }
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
