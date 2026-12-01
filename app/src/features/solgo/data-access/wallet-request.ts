/**
 * Wallet-signed transactions and the Mobile Wallet Adapter request guard.
 *
 * Blockhash: Solflare runs every sign request through its simulation service, which decides the
 * network from the transaction's blockhash. When the blockhash is newer than what that service's
 * devnet node has seen, the lookup fails and it falls back to "this transaction is for mainnet",
 * blocking the request with only a Close button ("Network mismatch"; Solflare issues report the
 * same transaction passing on a retry seconds later). The @solana/kit default commitment is
 * 'confirmed', i.e. a blockhash about a second old. Wallet-signed transactions therefore use a
 * finalized blockhash from ~AGE_SLOTS slots back (a few seconds older), which every caught-up
 * devnet node knows, and keep ~50 s of validity. Session-key bets never reach the wallet.
 */
import type { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Platform, ToastAndroid, TurboModuleRegistry } from 'react-native'
import type { TurboModule } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'

/** @wallet-ui/react-native-kit's default authorization cache key. */
const WALLET_AUTH_CACHE_KEY = 'authorization-cache'

type Rpc = ReturnType<typeof useMobileWallet>['client']['rpc']

const AGE_SLOTS = 12n
/** Blocks a blockhash stays valid for (MAX_PROCESSING_AGE). */
const BLOCKHASH_VALIDITY = 150n

export async function getWalletBlockhash(rpc: Rpc) {
  const latest = await rpc.getLatestBlockhash({ commitment: 'finalized' }).send()
  try {
    const block = await rpc
      .getBlock(latest.context.slot - AGE_SLOTS, {
        commitment: 'finalized',
        transactionDetails: 'none',
        rewards: false,
        maxSupportedTransactionVersion: 0,
      })
      .send()
    if (block && block.blockHeight != null) {
      return {
        context: latest.context,
        value: { blockhash: block.blockhash, lastValidBlockHeight: block.blockHeight + BLOCKHASH_VALIDITY },
      }
    }
  } catch {
    // Skipped slot or pruned block: the latest finalized blockhash is still a good choice.
  }
  return latest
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

/** How long Connect waits for the wallet before showing an error with a retry. */
export const CONNECT_TIMEOUT_MS = 30_000

export class WalletConnectTimeout extends Error {
  code = 'ERROR_CONNECT_TIMEOUT'
  constructor() {
    super('The wallet did not answer within 30 seconds.')
    this.name = 'WalletConnectTimeout'
  }
}

/** Aborts an MWA association still waiting for the wallet (patched native endSession), so a retry can start at once. */
function abortPendingWalletSession() {
  if (Platform.OS !== 'android') return
  try {
    const mod = TurboModuleRegistry.get<{ endSession: () => Promise<unknown> } & TurboModule>('SolanaMobileWalletAdapter')
    void mod?.endSession().catch(() => undefined)
  } catch {
    // Nothing to abort.
  }
}

/**
 * Connect with a deadline. Resolves when the wallet authorizes (the caller moves the UI on);
 * rejects with WalletConnectTimeout after CONNECT_TIMEOUT_MS so the screen can offer a Retry
 * if the wallet has not shown the request yet.
 */
/**
 * v14: back to the v4 wallet behaviour. Connect is a plain connect(): no JS deadline, no abort of
 * the native association and no clearing of the saved authorization (all added in v10-v13).
 */
export async function connectWithTimeout<T>(connect: () => Promise<T>): Promise<T> {
  return await connect()
}
