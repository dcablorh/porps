import { StatusBar } from 'expo-status-bar'
import { View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useOnboarding } from '../features/solgo/data-access/use-onboarding'
import { SolgoFeature } from '../features/solgo/solgo-feature'
import { OnboardingView } from '../features/solgo/ui/solgo-ui-onboarding'

// Safe-area insets (spec §30) are applied inside each screen's ScrollView.
export default function App() {
  const onboarding = useOnboarding()
  const { account, connect } = useMobileWallet()
  return (
    <View className="flex-1 bg-dusk-violet">
      {!onboarding.loaded ? null : onboarding.done ? (
        <SolgoFeature />
      ) : (
        <OnboardingView
          initial={onboarding.prefs}
          connected={!!account}
          onConnect={async () => {
            await connect()
          }}
          onFinish={onboarding.finish}
        />
      )}
      <StatusBar style="light" />
    </View>
  )
}
