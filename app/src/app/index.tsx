import { Redirect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { consoleOnThisPlatform } from '../features/console/console-gate'
import { loadConsoleStore } from '../features/console/console-context'
import type { ConsoleModeKey } from '../features/console/console-modes'
import { useOnboarding } from '../features/solgo/data-access/use-onboarding'
import { SolgoWebHome } from '../features/solgo/web/solgo-web-home'
import { OnboardingView } from '../features/solgo/ui/solgo-ui-onboarding'
import { reportWalletError } from '../features/solgo/data-access/wallet-errors'
import { connectWithTimeout } from '../features/solgo/data-access/wallet-request'

/** Boot: onboarding (outside the shell), then the console in the last-used mode (spec §6: Home is now the ModeDial). */
export default function App() {
  if (!consoleOnThisPlatform) return <SolgoWebHome />
  return <NativeBoot />
}

function NativeBoot() {
  const onboarding = useOnboarding()
  const { account, connect } = useMobileWallet()
  const [last, setLast] = useState<ConsoleModeKey | null>(null)
  useEffect(() => {
    loadConsoleStore().then((s) => setLast(s.lastMode ?? 'updown'))
  }, [])
  if (onboarding.loaded && onboarding.done && last) return <Redirect href={`/mode/${last}`} />
  return (
    <View className="flex-1 bg-dusk-violet">
      {onboarding.loaded && !onboarding.done ? (
        <OnboardingView
          initial={onboarding.prefs}
          connected={!!account}
          onConnect={async () => {
            try {
              await connectWithTimeout(() => connect())
            } catch (e) {
              reportWalletError(e, 'onboarding connect')
              throw e
            }
          }}
          onFinish={onboarding.finish}
        />
      ) : null}
      <StatusBar style="light" />
    </View>
  )
}
