import '../global.css'

import { Jersey10_400Regular } from '@expo-google-fonts/jersey-10'
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from '@expo-google-fonts/manrope'
import { useFonts } from 'expo-font'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Slot } from 'expo-router'
import { useEffect } from 'react'
import { View } from 'react-native'
import {
  AppIdentity,
  createSolanaDevnet,
  createSolanaLocalnet,
  MobileWalletProvider,
} from '@wallet-ui/react-native-kit'
import { NetworkProvider } from '../features/network/network-provider'
import { SessionLayer } from '../features/session/session-ui'
import { usePrefsState } from '../features/porps/data-access/player-prefs'
import { POP, setPopTheme, usePopTheme } from '../features/theme/pop-theme'

// Localnet: run `npx solana-mobile@latest localnet` to start it and forward it to the device.
const networks = [createSolanaDevnet(), createSolanaLocalnet({ url: 'http://localhost:8899' })]
// Wallets show (and some validate) this identity in the authorize prompt: an absolute https uri,
// and an icon path relative to it (https://solgo-web.vercel.app/favicon.ico).
export const identity: AppIdentity = { name: 'Porps', uri: 'https://solgo-web.vercel.app', icon: 'favicon.ico' }
const queryClient = new QueryClient()

/** Shell finish: follows the player's preference; the keyed View re-mounts the tree so every screen re-reads the tokens. */
function PopThemeRoot({ children }: { children: React.ReactNode }) {
  const { prefs } = usePrefsState()
  useEffect(() => setPopTheme(prefs.shell === 'smoked' ? 'smoked' : 'orange'), [prefs.shell])
  const theme = usePopTheme()
  return (
    <View key={theme} style={{ flex: 1, backgroundColor: POP.ground }}>
      {children}
    </View>
  )
}

export default function Layout() {
  // Jersey 10 = pixel display voice, Manrope = everything readable (see docs/design/porps-arcade-sketchpad.md).
  const [fontsLoaded, fontError] = useFonts({
    Jersey10_400Regular,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  })
  // Hold the first frame until the fonts are in (or failed: fall back to system faces rather than block).
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: POP.ground }} />
  return (
    <QueryClientProvider client={queryClient}>
      <NetworkProvider
        networks={networks}
        render={({ selectedNetwork }) => (
          <MobileWalletProvider cluster={selectedNetwork} identity={identity}>
            <PopThemeRoot>
              <Slot />
              <SessionLayer />
            </PopThemeRoot>
          </MobileWalletProvider>
        )}
      />
    </QueryClientProvider>
  )
}
