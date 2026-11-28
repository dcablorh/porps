/**
 * Wallet-signed transactions and the Mobile Wallet Adapter request guard.
 *
 * Blockhash: Solflare runs every sign request through its simulation service, which decides the
 * network from the transaction's blockhash. A blockhash fetched at 'confirmed' (the @solana/kit
 * default) is often too new for that check on devnet, so it falls back to "this transaction is
 * for mainnet" and blocks the request with only a Close button ("Network mismatch"). A
 * 'finalized' blockhash is ~13 s old, known to every devnet node, and still valid for ~45 s more.
 * Session-key bets are signed on the phone and never reach the wallet, so they keep 'confirmed'.
 */
import type { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Platform, ToastAndroid } from 'react-native'

type Rpc = ReturnType<typeof useMobileWallet>['client']['rpc']

export function getWalletBlockhash(rpc: Rpc) {
  return rpc.getLatestBlockhash({ commitment: 'finalized' }).send()
}

let inFlight = false
export const isWalletRequestOpen = () => inFlight

export class WalletRequestBusy extends Error {
  constructor() {
    super('A wallet request is already open. Finish or close it in your wallet, then tap again.')
    this.name = 'WalletRequestBusy'
  }
}

const SLOW_MS = 25_000

/**
 * One wallet request at a time, and a hint when the wallet stays silent. Without the guard a
 * second tap queued another association behind the first; without the hint a wallet that opened
 * to its home screen looked like the app had frozen.
 */
export async function walletRequest<T>(fn: () => Promise<T>): Promise<T> {
  if (inFlight) throw new WalletRequestBusy()
  inFlight = true
  const slow = setTimeout(() => {
    if (Platform.OS === 'android')
      ToastAndroid.show(
        'Still waiting for your wallet. No request showing? Press Back in the wallet to return here, then tap again.',
        ToastAndroid.LONG,
      )
  }, SLOW_MS)
  try {
    return await fn()
  } finally {
    clearTimeout(slow)
    inFlight = false
  }
}
