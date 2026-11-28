import '../global.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Slot } from 'expo-router'
import {
  AppIdentity,
  createSolanaDevnet,
  createSolanaLocalnet,
  MobileWalletProvider,
} from '@wallet-ui/react-native-kit'
import { NetworkProvider } from '../features/network/network-provider'
import { SessionLayer } from '../features/session/session-ui'
import { AppUpdateLayer } from '../features/update/update-store'

// Localnet: run `npx solana-mobile@latest localnet` to start it and forward it to the device.
const networks = [createSolanaDevnet(), createSolanaLocalnet({ url: 'http://localhost:8899' })]
// Wallets show (and some validate) this identity in the authorize prompt: an absolute https uri,
// and an icon path relative to it (https://solgo-web.vercel.app/favicon.ico).
export const identity: AppIdentity = { name: 'SOLGO', uri: 'https://solgo-web.vercel.app', icon: 'favicon.ico' }
const queryClient = new QueryClient()

export default function Layout() {
  return (
    <QueryClientProvider client={queryClient}>
      <NetworkProvider
        networks={networks}
        render={({ selectedNetwork }) => (
          <MobileWalletProvider cluster={selectedNetwork} identity={identity}>
            <Slot />
            <SessionLayer />
            <AppUpdateLayer />
          </MobileWalletProvider>
        )}
      />
    </QueryClientProvider>
  )
}
