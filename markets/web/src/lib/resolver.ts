/**
 * Read-only views of porps_resolver accounts (layouts mirror markets/resolver/client/layout.ts).
 * PorpsMarket ["pmkt", market] holds the on-chain strike; Audit ["audit", market] is written by the
 * permissionless resolve with the Pyth print it settled on.
 */
import { PublicKey, type Connection } from '@solana/web3.js'
import { Buffer } from 'buffer'
import { RESOLVER_ID } from './config'

const seed = (s: string) => new TextEncoder().encode(s)
export const porpsMarketPda = (m: PublicKey) => PublicKey.findProgramAddressSync([seed('pmkt'), m.toBytes()], RESOLVER_ID)[0]
export const auditPda = (m: PublicKey) => PublicKey.findProgramAddressSync([seed('audit'), m.toBytes()], RESOLVER_ID)[0]
export const configPda = () => PublicKey.findProgramAddressSync([seed('config')], RESOLVER_ID)[0]

export interface ResolverMarket { strikePrice: bigint; strikeConf: bigint; strikeExpo: number; strikePublishTime: number; resolved: boolean; feedId: string; maxConfBps: number; horizonSecs: number }
export function decodePorpsMarket(d: Buffer): ResolverMarket {
  let o = 8 + 32 + 8
  const horizonSecs = d.readUInt32LE(o); o += 4
  o += 16 // start_ts, end_ts
  const strikePrice = d.readBigInt64LE(o); o += 8
  const strikeConf = d.readBigUInt64LE(o); o += 8
  const strikeExpo = d.readInt32LE(o); o += 4
  const strikePublishTime = Number(d.readBigInt64LE(o)); o += 8
  const resolved = d[o] === 1; o += 2
  const feedId = d.subarray(o, o + 32).toString('hex'); o += 32
  return { strikePrice, strikeConf, strikeExpo, strikePublishTime, resolved, feedId, maxConfBps: d.readUInt16LE(o), horizonSecs }
}

export interface ResolverAudit {
  account: string; strikePrice: bigint; strikeExpo: number; price: bigint; conf: bigint; expo: number; publishTime: number
  feedId: string; priceUpdate: string; outcome: 'up' | 'down'; resolver: string; resolvedSlot: number; resolvedTs: number
}
export function decodeAudit(account: string, d: Buffer): ResolverAudit {
  let o = 8 + 32 + 8
  const strikePrice = d.readBigInt64LE(o); o += 8
  const strikeExpo = d.readInt32LE(o); o += 4
  const price = d.readBigInt64LE(o); o += 8
  const conf = d.readBigUInt64LE(o); o += 8
  const expo = d.readInt32LE(o); o += 4
  const publishTime = Number(d.readBigInt64LE(o)); o += 8
  const feedId = d.subarray(o, o + 32).toString('hex'); o += 32
  const priceUpdate = new PublicKey(d.subarray(o, o + 32)).toBase58(); o += 32
  const outcome = d[o] === 0 ? 'up' : 'down'; o += 1
  const resolver = new PublicKey(d.subarray(o, o + 32)).toBase58(); o += 32
  const resolvedSlot = Number(d.readBigUInt64LE(o)); o += 8
  return { account, strikePrice, strikeExpo, price, conf, expo, publishTime, feedId, priceUpdate, outcome, resolver, resolvedSlot, resolvedTs: Number(d.readBigInt64LE(o)) }
}

/** On-chain strike for resolver markets, keyed by market PDA (one RPC call). */
export async function fetchResolverMarkets(conn: Connection, markets: PublicKey[]) {
  const out = new Map<string, ResolverMarket>()
  for (let i = 0; i < markets.length; i += 100) {
    const chunk = markets.slice(i, i + 100)
    const infos = await conn.getMultipleAccountsInfo(chunk.map(porpsMarketPda), 'confirmed')
    infos.forEach((a, j) => { if (a && a.owner.equals(RESOLVER_ID)) out.set(chunk[j].toBase58(), decodePorpsMarket(Buffer.from(a.data))) })
  }
  return out
}

export async function fetchResolverAudit(conn: Connection, market: PublicKey): Promise<ResolverAudit | null> {
  const pda = auditPda(market)
  const a = await conn.getAccountInfo(pda, 'confirmed')
  return a && a.owner.equals(RESOLVER_ID) ? decodeAudit(pda.toBase58(), Buffer.from(a.data)) : null
}
