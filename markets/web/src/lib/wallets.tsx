/**
 * Solana wallets on the markets site: wallet-standard auto-detection (Solflare,
 * Phantom, Backpack, Glow, Coinbase Wallet, and any other standard wallet the
 * browser has installed), plus Solana Mobile Wallet Adapter on Android/Seeker
 * and Solflare / Phantom mobile browse deep links. The burner wallet stays the
 * zero-setup path. Everything signs on devnet.
 */
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { WalletReadyState } from '@solana/wallet-adapter-base'
import { explicitBurnerRecent, readWalletChoice, saveWalletChoice, setWalletError } from './walletChoice'
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react'
import { WalletAdapterNetwork, type Adapter, type WalletName } from '@solana/wallet-adapter-base'
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare'
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom'
import {
  createDefaultAddressSelector,
  createDefaultAuthorizationResultCache,
  createDefaultWalletNotFoundHandler,
  SolanaMobileWalletAdapter,
} from '@solana-mobile/wallet-adapter-mobile'
import { AnchorProvider, type Wallet } from '@anchor-lang/core'
import { Connection, PublicKey, type Transaction, type VersionedTransaction } from '@solana/web3.js'
import { PmAmmClient } from '@pm-amm/sdk'
import { PM_AMM_PROGRAM_ID, RPC_URL } from './config'
import { USDC_MINT } from './collateral'
import { rpcFetch } from './rpc'

export const APP_URL = 'https://porps-markets.vercel.app'

export const isMobileBrowser = () =>
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Opera Mini|IEMobile/i.test(navigator.userAgent)

/** Open this page inside the Solflare or Phantom in-app browser (mobile deep link). */
export function browseDeepLink(kind: 'solflare' | 'phantom', page = typeof location !== 'undefined' ? location.href : APP_URL) {
  const u = encodeURIComponent(page)
  const ref = encodeURIComponent(APP_URL)
  return kind === 'solflare'
    ? `https://solflare.com/ul/v1/browse/${u}?ref=${ref}`
    : `https://phantom.app/ul/browse/${u}?ref=${ref}`
}

export function walletsForProvider(): Adapter[] {
  const list: Adapter[] = [
    new SolflareWalletAdapter({ network: WalletAdapterNetwork.Devnet }),
    new PhantomWalletAdapter(),
  ]
  if (typeof window !== 'undefined') {
    list.unshift(new SolanaMobileWalletAdapter({
      addressSelector: createDefaultAddressSelector(),
      appIdentity: { name: 'Porps', uri: APP_URL, icon: '/device-porps.jpg' },
      authorizationResultCache: createDefaultAuthorizationResultCache(),
      cluster: 'devnet',
      onWalletNotFound: createDefaultWalletNotFoundHandler(),
    }))
  }
  return list
}

/** Solflare first, then Phantom, then other detected wallets (installed before not-detected). */
export function sortWallets<T extends { adapter: { name: string }; readyState: string }>(wallets: T[]): T[] {
  const rank = (n: string) => (/^solflare$/i.test(n) ? 0 : /^phantom$/i.test(n) ? 1 : /mobile/i.test(n) ? 2 : 10)
  const ready = (s: string) => (s === 'Installed' || s === 'Loadable' ? 0 : 1)
  return [...wallets].sort((a, b) => ready(a.readyState) - ready(b.readyState) || rank(a.adapter.name) - rank(b.adapter.name) || a.adapter.name.localeCompare(b.adapter.name))
}

export type SignerWallet = {
  publicKey: PublicKey
  signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>
  signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]>
}

export function walletClient(conn: Connection, w: SignerWallet) {
  const wrap = {
    publicKey: w.publicKey,
    signTransaction: <T extends Transaction | VersionedTransaction>(tx: T) => w.signTransaction(tx),
    signAllTransactions: <T extends Transaction | VersionedTransaction>(txs: T[]) => w.signAllTransactions(txs),
  }
  return PmAmmClient.fromProvider(new AnchorProvider(conn, wrap as Wallet, { commitment: 'confirmed' }), PM_AMM_PROGRAM_ID, USDC_MINT)
}


/**
 * Keeps the external wallet the user picked across visits. When a wallet connects, its name is remembered.
 * On load (or when the tab comes back), if a wallet is remembered but not connected, select it so the
 * provider's autoConnect reconnects it silently. Only "Use the burner instead" forgets it.
 */
function WalletChoiceKeeper() {
  const { wallets, wallet, connected, connecting, select } = useWallet()
  const connectedName = connected && wallet ? wallet.adapter.name : null
  useEffect(() => {
    if (connectedName) { saveWalletChoice(connectedName); setWalletError(null) }
  }, [connectedName])

  const selectRef = useRef(select)
  selectRef.current = select
  const stateRef = useRef({ wallets, wallet, connected, connecting })
  stateRef.current = { wallets, wallet, connected, connecting }
  const tried = useRef<string | null>(null)
  useEffect(() => {
    const attempt = () => {
      const s = stateRef.current
      const choice = readWalletChoice()
      if (!choice || s.connected || s.connecting || explicitBurnerRecent()) return
      const w = s.wallets.find((x) => x.adapter.name === choice)
      if (!w || !(w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable)) return
      // One silent attempt per page view (reset when the tab becomes visible again), so a wallet that
      // refuses or is slow cannot cause a select/connect loop. The remembered choice is kept either way.
      if (tried.current === choice) return
      tried.current = choice
      if (s.wallet?.adapter.name === choice) {
        // Selected but not connected (e.g. autoConnect ran before the wallet was ready).
        s.wallet.adapter.autoConnect().catch(() => { /* stays on the burner for now */ })
        return
      }
      selectRef.current(choice as WalletName)
    }
    attempt()
    const onVisible = () => { if (document.visibilityState === 'visible') { tried.current = null; attempt() } }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', onVisible)
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('pageshow', onVisible) }
  }, [wallets, wallet, connected, connecting])
  return null
}

/** Wallet adapters report failures here (rejected, locked, not ready). Keep the reason for the menu. */
function onWalletError(e: Error) {
  const m = String(e?.message || e?.name || 'unknown error')
  if (/WalletNotSelected|WalletDisconnected/i.test(e?.name || '')) return
  console.warn('wallet error', e?.name, m)
  setWalletError(/reject|cancel|denied/i.test(m) ? 'The wallet request was cancelled.' : `Wallet did not connect: ${m}`)
}

export function WalletProviders({ children }: { children: ReactNode }) {
  const wallets = useMemo(() => walletsForProvider(), [])
  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: 'confirmed', fetch: rpcFetch }}>
      <WalletProvider wallets={wallets} autoConnect onError={onWalletError}><WalletChoiceKeeper />{children}</WalletProvider>
    </ConnectionProvider>
  )
}

export type { WalletName }
