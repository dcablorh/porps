// GENERATED from markets/keeper/src/resolver.ts by scripts/sync-keeper.sh. Edit the original.
/**
 * porps_resolver integration (markets/resolver, by the Smart contract track).
 *
 * When the resolver program is deployed, initialized, and the keeper wallet is its admin, new markets are
 * created through `create_market` (the pm-AMM authority becomes the resolver's authority PDA, the strike is
 * read on chain from the market's Pyth feed) and settled through the permissionless `resolve` (Pyth checks
 * on chain, outcome stored in an Audit PDA). Until then the keeper keeps the direct pm-AMM path.
 *
 *   PORPS_RESOLVER=auto (default)  use the resolver for RESOLVER_ASSETS once it is ready, else the direct path
 *   PORPS_RESOLVER=off             never create through the resolver (markets it already owns still settle)
 *   RESOLVER_ASSETS=SOL,BTC        assets opened through the resolver. ETH is left out by default because its
 *                                  devnet push feed has been seen ~2 min apart, close to the on-chain settle window.
 */
import type { Connection, PublicKey } from '@solana/web3.js'
import * as R from './resolver-layout.js'

export { R }
const env = (k: string) => (typeof process !== 'undefined' ? process.env[k] : undefined)
export const RESOLVER_MODE = (env('PORPS_RESOLVER') || 'auto').toLowerCase()
export const RESOLVER_ASSETS = (env('RESOLVER_ASSETS') || 'SOL,BTC').split(',').map((s) => s.trim().toUpperCase())
export const RESOLVER_AUTHORITY = R.authorityPda()

export interface ResolverStatus {
  /** Program account exists and is executable. */
  deployed: boolean
  /** Deployed, initialized, keeper is admin, mode allows creates. */
  ready: boolean
  why: string
  cfg?: R.ConfigAccount
  /** Asset symbols with an allowlisted FeedConfig. */
  feeds: Set<string>
}

export async function resolverStatus(conn: Connection, admin: PublicKey): Promise<ResolverStatus> {
  const none = (why: string, deployed = false): ResolverStatus => ({ deployed, ready: false, why, feeds: new Set() })
  const [prog, cfgAcc] = await conn.getMultipleAccountsInfo([R.RESOLVER_PROGRAM_ID, R.configPda()], 'confirmed')
  if (!prog?.executable) return none(`resolver program ${R.RESOLVER_PROGRAM_ID.toBase58()} is not deployed`)
  if (!cfgAcc) return none('resolver is deployed but not initialized', true)
  const cfg = R.decodeConfig(cfgAcc.data)
  const syms = Object.keys(R.FEEDS) as R.Asset[]
  const feedAccs = await conn.getMultipleAccountsInfo(syms.map((s) => R.feedPda(R.FEEDS[s].feedId)), 'confirmed')
  const feeds = new Set(syms.filter((_, i) => !!feedAccs[i]))
  if (!cfg.admin.equals(admin)) return { deployed: true, ready: false, why: `resolver admin is ${cfg.admin.toBase58()}, not the keeper`, cfg, feeds }
  if (RESOLVER_MODE === 'off') return { deployed: true, ready: false, why: 'PORPS_RESOLVER=off', cfg, feeds }
  return { deployed: true, ready: true, why: 'ready', cfg, feeds }
}

/** True if this market should be opened through the resolver right now. */
export function useResolverFor(s: ResolverStatus | null, symbol: string, printAgeSecs: number) {
  return !!s?.ready && !!s.cfg && RESOLVER_ASSETS.includes(symbol) && s.feeds.has(symbol) && printAgeSecs <= s.cfg.maxOpenAgeSecs - 10
}
