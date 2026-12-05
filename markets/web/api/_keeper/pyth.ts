// GENERATED from markets/keeper/src/pyth.ts by scripts/sync-keeper.sh. Edit the original.
import type { Connection } from '@solana/web3.js'
import { PYTH_SOL_USD_ACCOUNT } from './config.js'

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

export async function readSolUsd(conn: Connection): Promise<PythPrint> {
  const info = await conn.getAccountInfo(PYTH_SOL_USD_ACCOUNT, 'confirmed')
  if (!info) throw new Error('Pyth SOL/USD account not found')
  return decodePriceUpdateV2(info.data)
}

/** Price as a fixed 4-decimal integer (USD * 1e4), rounded half up. */
export function toE4(price: bigint, exponent: number): bigint {
  const shift = -exponent - 4
  if (shift <= 0) return price * 10n ** BigInt(-shift)
  const d = 10n ** BigInt(shift)
  return (price + d / 2n) / d
}

export const formatE4 = (e4: bigint) => {
  const s = e4.toString().padStart(5, '0')
  return `${s.slice(0, -4)}.${s.slice(-4)}`
}
