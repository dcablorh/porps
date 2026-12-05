import { PublicKey, type Connection } from '@solana/web3.js'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
import type { MarketAccount, PmAmmClient } from '@pm-amm/sdk'
import { BUILDER } from './config'
import { assetOf, type AssetInfo } from './assets'
import { marketState, type MarketState } from './pm-amm-helpers'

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
}

export const nameOf = (m: MarketAccount) => new TextDecoder().decode(Uint8Array.from(m.name as number[])).replace(/\0+$/, '')

export function parseName(name: string) {
  const r = /^([A-Z]+) ≥ \$(\d+\.\d+) · .+ · (\w+)$/.exec(name)
  const asset = r && assetOf(r[1])
  if (!r || !asset || r[2].split('.')[1].length !== asset.dp) return null
  return { asset, strikeText: r[2], strike: Number(r[2]), horizon: r[3] }
}

/** Every Porps market (created by the keeper wallet), in one RPC call. */
export async function fetchPorpsMarkets(client: PmAmmClient): Promise<PorpsMarket[]> {
  const ns = client.program.account as unknown as {
    market: { all(f: unknown[]): Promise<{ publicKey: PublicKey; account: MarketAccount }[]> }
  }
  const all = await ns.market.all([{ dataSize: 443 }, { memcmp: { offset: 8, bytes: BUILDER.toBase58() } }])
  const out: PorpsMarket[] = []
  for (const { publicKey, account } of all) {
    const name = nameOf(account)
    const p = parseName(name)
    if (!p) continue
    out.push({ pda: publicKey, account, name, ...p, startTs: account.startTs.toNumber(), endTs: account.endTs.toNumber(), state: marketState(account) })
  }
  return out.sort((a, b) => b.endTs - a.endTs)
}

export interface Holding { market: PorpsMarket; yes: number; no: number }

/** The player's UP (YES) and DOWN (NO) token balances across markets, in one RPC call. */
export async function fetchHoldings(conn: Connection, client: PmAmmClient, owner: PublicKey, markets: PorpsMarket[]): Promise<Holding[]> {
  if (!markets.length) return []
  const keys = markets.flatMap((m) => [
    getAssociatedTokenAddressSync(client.yesMint(m.pda), owner),
    getAssociatedTokenAddressSync(client.noMint(m.pda), owner),
  ])
  const infos: Awaited<ReturnType<Connection['getMultipleParsedAccounts']>>['value'] = []
  for (let i = 0; i < keys.length; i += 100) infos.push(...(await conn.getMultipleParsedAccounts(keys.slice(i, i + 100))).value)
  const amt = (i: number) => {
    const d = infos[i]?.data as { parsed?: { info?: { tokenAmount?: { uiAmount?: number } } } } | undefined
    return d?.parsed?.info?.tokenAmount?.uiAmount ?? 0
  }
  return markets.map((market, i) => ({ market, yes: amt(2 * i), no: amt(2 * i + 1) })).filter((h) => h.yes > 0 || h.no > 0)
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
