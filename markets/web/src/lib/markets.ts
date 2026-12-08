import { PublicKey, type Connection } from '@solana/web3.js'
import { TOKEN_PROGRAM_ID } from '@solana/spl-token'
import type { MarketAccount, PmAmmClient } from '@pm-amm/sdk'
import { BUILDER, RESOLVER_AUTHORITY } from './config'
import { fetchResolverMarkets, type ResolverMarket } from './resolver'
import { assetOf, type AssetInfo } from './assets'
import { marketState, type MarketState } from './pm-amm-helpers'
import { collOf, type Coll } from './collateral'

export interface PorpsMarket {
  pda: PublicKey
  asset: AssetInfo
  account: MarketAccount
  name: string
  strike: number
  strikeText: string
  horizon: string
  startTs: number
  endTs: number
  state: MarketState
  /** Trading token for this market (USDC or SOL). Markets on any other mint (the retired USDC) are skipped. */
  coll: Coll
  /** Opened through porps_resolver: settled by its permissionless resolve, with an Audit PDA. */
  viaResolver?: boolean
  resolver?: ResolverMarket
}

export const nameOf = (m: MarketAccount) => new TextDecoder().decode(Uint8Array.from(m.name as number[])).replace(/\0+$/, '')

export function parseName(name: string) {
  const r = /^([A-Z]+) ≥ \$(\d+\.\d+) · .+ · (\w+)$/.exec(name)
  const asset = r && assetOf(r[1])
  if (!r || !asset || r[2].split('.')[1].length !== asset.dp) return null
  return { asset, strikeText: r[2], strike: Number(r[2]), horizon: r[3] }
}

/** Every Porps market: authority = the keeper wallet, or the porps_resolver authority PDA. */
export async function fetchPorpsMarkets(client: PmAmmClient): Promise<PorpsMarket[]> {
  const ns = client.program.account as unknown as {
    market: { all(f: unknown[]): Promise<{ publicKey: PublicKey; account: MarketAccount }[]> }
  }
  const q = (a: PublicKey) => ns.market.all([{ dataSize: 443 }, { memcmp: { offset: 8, bytes: a.toBase58() } }])
  const [mine, viaPda] = await Promise.all([q(BUILDER), q(RESOLVER_AUTHORITY).catch(() => [])])
  const out: PorpsMarket[] = []
  const add = (list: typeof mine, viaResolver: boolean) => {
    for (const { publicKey, account } of list) {
      const name = nameOf(account)
      const p = parseName(name)
      const coll = collOf(account.collateralMint)
      if (!p || !coll) continue
      const endTs = account.endTs.toNumber()
      out.push({ pda: publicKey, account, name, ...p, coll, startTs: account.startTs.toNumber(), endTs, state: marketState(account), viaResolver })
    }
  }
  add(mine, false); add(viaPda, true)
  const rs = out.filter((m) => m.viaResolver)
  if (rs.length) {
    // the resolver stores the exact strike it read on chain; prefer it over the rounded one in the name
    const onchain = await fetchResolverMarkets(client.program.provider.connection, rs.map((m) => m.pda)).catch(() => new Map<string, ResolverMarket>())
    for (const m of rs) {
      const r = onchain.get(m.pda.toBase58())
      if (r) { m.resolver = r; m.strike = Number(r.strikePrice) * 10 ** r.strikeExpo }
    }
  }
  return out.sort((a, b) => b.endTs - a.endTs)
}

export interface Holding { market: PorpsMarket; yes: number; no: number }

/**
 * The player's UP (YES) and DOWN (NO) token balances across ALL Porps markets. Reads every token account the wallet
 * owns (one RPC call) and matches mints to markets, so older rounds (outside the newest 90) are not missed, and it
 * also finds outcome tokens held in non-associated token accounts.
 */
export async function fetchHoldings(conn: Connection, _client: PmAmmClient, owner: PublicKey, markets: PorpsMarket[]): Promise<Holding[]> {
  if (!markets.length) return []
  const byMint = new Map<string, number>()
  const res = await conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID })
  for (const { account } of res.value) {
    const info = account.data.parsed?.info as { mint?: string; tokenAmount?: { uiAmount?: number | null } } | undefined
    if (!info?.mint) continue
    byMint.set(info.mint, (byMint.get(info.mint) || 0) + Number(info.tokenAmount?.uiAmount || 0))
  }
  return markets
    .map((market) => ({ market, yes: byMint.get(market.account.yesMint.toBase58()) || 0, no: byMint.get(market.account.noMint.toBase58()) || 0 }))
    .filter((h) => h.yes > 0 || h.no > 0)
}

export interface AuditRecord {
  sig: string
  t: 'open' | 'resolve'
  a?: string; c?: string; slot?: number; blockTime?: number | null; m: string
  px: string; ex: number; pt: number; k: string; s?: string; w?: 'yes' | 'no'; stale?: boolean; feed: string; fid: string; end: number
}

/** Porps audit memos (open and resolve) from the market account's transaction history. */
export async function fetchAudit(conn: Connection, market: PublicKey): Promise<AuditRecord[]> {
  const sigs = await conn.getSignaturesForAddress(market, { limit: 50 })
  const out: AuditRecord[] = []
  for (const s of sigs) {
    if (!s.memo) continue
    const i = s.memo.indexOf('{')
    try {
      const j = JSON.parse(s.memo.slice(i))
      if (j.p === 'porps') out.push({ ...j, sig: s.signature, slot: s.slot, blockTime: s.blockTime })
    } catch { /* not ours */ }
  }
  return out
}
