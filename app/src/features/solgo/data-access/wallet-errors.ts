import { Platform, ToastAndroid } from 'react-native'

/** The user closed or backed out of the wallet (or it dropped the request) before answering. */
export function isWalletClosed(e: unknown): boolean {
  const err = e as { code?: unknown; message?: unknown } | null
  const code = err && err.code != null ? String(err.code) : ''
  const lower = `${code} ${err && typeof err.message === 'string' ? err.message : String(e)}`.toLowerCase()
  return (
    code === 'ERROR_SESSION_CLOSED' ||
    code === 'ERROR_ASSOCIATION_CANCELLED' ||
    lower.includes('cancellationexception') ||
    lower.includes('cancelled by user') ||
    lower.includes('canceled by user') ||
    lower.includes('wallet closed') ||
    lower.includes('session already closed')
  )
}

/**
 * Makes Mobile Wallet Adapter failures visible. Every connect/sign path used to swallow the error,
 * so a wallet that opened and then gave up looked like "nothing happened". Shows an Android toast
 * with a short reason plus the raw code/message, and logs the full error.
 */
export function describeWalletError(e: unknown): string {
  const err = e as { code?: unknown; message?: unknown; name?: unknown } | null
  const code = err && err.code != null ? String(err.code) : ''
  const message = err && typeof err.message === 'string' ? err.message : String(e)
  const raw = [code, message].filter(Boolean).join(': ')
  const lower = `${code} ${message}`.toLowerCase()
  // Friendly, final messages: no raw Java text for things the user did on purpose.
  if (err && err.name === 'WalletRequestBusy') return message
  if (isWalletClosed(e))
    return 'You closed the wallet request. Tap again to retry. (If Solflare said "Network mismatch", wait a few seconds first.)'
  if (
    code === '-3' ||
    code === '-4' ||
    lower.includes('not signed') ||
    lower.includes('declined') ||
    lower.includes('rejected')
  )
    return 'You declined in the wallet. Nothing was signed. Tap again to retry.'
  let reason: string
  if (code === 'ERROR_WALLET_NOT_FOUND' || lower.includes('no installed wallet')) {
    reason = 'No Mobile Wallet Adapter wallet found. Install Phantom or Solflare.'
  } else if (code === 'ERROR_SESSION_TIMEOUT' || lower.includes('timed out')) {
    reason = 'The wallet did not answer in time. Open the wallet, unlock it, then tap again.'
  } else if (code === '-1' || lower.includes('authorization')) {
    reason = 'The wallet declined the connection. Check it is set to Devnet and try again.'
  } else if (lower.includes('identity')) {
    reason = 'The app identity was rejected by the wallet.'
  } else {
    reason = 'Wallet request failed. Tap again to retry.'
  }
  return raw && !reason.includes(raw) ? `${reason}\n${raw}` : reason
}

export function reportWalletError(e: unknown, context = 'wallet'): void {
  const text = describeWalletError(e)
  console.warn(`[${context}]`, text, e)
  if (Platform.OS === 'android') ToastAndroid.show(text.slice(0, 300), ToastAndroid.LONG)
}
