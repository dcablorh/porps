/**
 * Remembers which external wallet (Phantom, Solflare, Mobile Wallet Adapter, any Wallet Standard wallet)
 * the user picked, so the app reconnects it on the next visit instead of falling back to the burner.
 * The wallet adapter's own "walletName" entry is cleared whenever the adapter reports a disconnect, and
 * mobile browsers / in-wallet browsers can report one when the tab is closed or backgrounded. This key is
 * only cleared when the user explicitly goes back to the burner ("Use the burner instead").
 */
export const CHOICE_KEY = 'porps-wallet-choice'
export const ADAPTER_KEY = 'walletName'
let memory: string | null = null

export function readWalletChoice(): string | null {
  try { return localStorage.getItem(CHOICE_KEY) || memory } catch { return memory }
}

export function saveWalletChoice(name: string) {
  memory = name
  try { localStorage.setItem(CHOICE_KEY, name) } catch { /* private mode */ }
}

export function clearWalletChoice() {
  memory = null
  try { localStorage.removeItem(CHOICE_KEY) } catch { /* private mode */ }
}

/** Put the remembered wallet back into the adapter's storage before WalletProvider reads it. */
export function seedAdapterWalletName() {
  const choice = readWalletChoice()
  if (!choice) return
  try {
    if (!localStorage.getItem(ADAPTER_KEY)) localStorage.setItem(ADAPTER_KEY, JSON.stringify(choice))
  } catch { /* private mode */ }
}

let explicitAt = 0
/** The user pressed "Use the burner instead". */
export function markExplicitBurner() {
  explicitAt = Date.now()
  clearWalletChoice()
}
export const explicitBurnerRecent = () => Date.now() - explicitAt < 5000

/** Last wallet connection problem, shown in the wallet menu so a failed connect is never silent. */
let lastError: string | null = null
const listeners = new Set<() => void>()
export const getWalletError = () => lastError
export function setWalletError(msg: string | null) {
  if (lastError === msg) return
  lastError = msg
  listeners.forEach((l) => l())
}
export function subscribeWalletError(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
