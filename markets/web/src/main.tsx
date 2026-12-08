import './polyfills'
import './design/tokens.css'
import './design/porps.css'
import './design/sheet.css'
import './design/screens.css'
import './design/pages.css'
import './design/console.css'

// Solana libs read Buffer at import time, so the app loads after the polyfill.
import { seedAdapterWalletName } from './lib/walletChoice'
// Restore the external wallet the user picked last time before the wallet provider reads its storage.
seedAdapterWalletName()
import('./App').then(({ mount }) => mount(document.getElementById('root')!))
