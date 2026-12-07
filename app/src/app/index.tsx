import { Redirect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { consoleOnThisPlatform } from '../features/console/console-gate'
import { loadConsoleStore } from '../features/console/console-context'
import type { ConsoleModeKey } from '../features/console/console-modes'
import { useOnboarding } from '../features/porps/data-access/use-onboarding'
import { PorpsWebHome } from '../features/porps/web/porps-web-home'
import { OnboardingView } from '../features/porps/ui/porps-ui-onboarding'
import { reportWalletError } from '../features/porps/data-access/wallet-errors'
import { connectWithTimeout } from '../features/porps/data-access/wallet-request'

/** Boot: onboarding (outside the shell), then the console in the last-used mode (spec §6: Home is now the ModeDial). */
export default function App() {
  if (!consoleOnThisPlatform) return <PorpsWebHome />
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
    <View className="flex-1 bg-lcd">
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
      {/* Light canvas, so the status bar has to be dark or the clock disappears. */}
      <StatusBar style="dark" />
    </View>
  )
}
