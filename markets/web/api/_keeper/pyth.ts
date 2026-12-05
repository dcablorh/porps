// GENERATED from markets/keeper/src/pyth.ts by scripts/sync-keeper.sh. Edit the original.
import type { Connection } from '@solana/web3.js'
import type { Asset } from './config.js'

export interface PythPrint {
  feedIdHex: string
  price: bigint
  conf: bigint
  exponent: number
  publishTime: number
  verified: boolean
}

/** Decode a Pyth PriceUpdateV2 account: discriminator, write authority, verification level, PriceFeedMessage. */
export function decodePriceUpdateV2(data: Buffer): PythPrint {
  let o = 8 + 32
  const level = data[o]
  o += level === 1 ? 1 : 2
  const feedIdHex = data.subarray(o, o + 32).toString('hex')
  o += 32
  return {
    feedIdHex,
    price: data.readBigInt64LE(o),
    conf: data.readBigUInt64LE(o + 8),
    exponent: data.readInt32LE(o + 16),
    publishTime: Number(data.readBigInt64LE(o + 20)),
    verified: level === 1,
  }
}

/** Latest print for each asset, in one RPC call. Throws if a feed id does not match. */
export async function readPrints(conn: Connection, assets: Asset[]): Promise<Map<string, PythPrint>> {
  const infos = await conn.getMultipleAccountsInfo(assets.map((a) => a.account), 'confirmed')
  const out = new Map<string, PythPrint>()
  assets.forEach((a, i) => {
    const info = infos[i]
    if (!info) return
    const p = decodePriceUpdateV2(info.data)
    if (p.feedIdHex !== a.feedId) throw new Error(`${a.symbol}: feed id mismatch`)
    out.set(a.symbol, p)
  })
  return out
}

/** Price as a fixed-point integer with `dp` decimals (USD * 10^dp), rounded half up. */
export function toFixedDp(price: bigint, exponent: number, dp: number): bigint {
  const shift = -exponent - dp
  if (shift <= 0) return price * 10n ** BigInt(-shift)
  const d = 10n ** BigInt(shift)
  return (price + d / 2n) / d
}

export const formatFixed = (v: bigint, dp: number) => {
  const s = v.toString().padStart(dp + 1, '0')
  return `${s.slice(0, -dp)}.${s.slice(-dp)}`
}
