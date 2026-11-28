import { getBase64Encoder, type Address } from '@solana/kit'
import type { Rpc } from './rpc'

export interface PriceUpdate {
  feedIdHex: string
  price: bigint
  conf: bigint
  exponent: number
  publishTime: number
  verified: boolean
}

/** Decode a Pyth PriceUpdateV2 account (discriminator, write authority, verification level, PriceFeedMessage). */
export function decodePriceUpdateV2(data: Uint8Array): PriceUpdate {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let o = 8 + 32
  const level = data[o]
  o += level === 1 ? 1 : 2 // Full = 1 byte, Partial { num_signatures } = 2 bytes
  const feedIdHex = Buffer.from(data.subarray(o, o + 32)).toString('hex')
  o += 32
  return {
    feedIdHex,
    price: view.getBigInt64(o, true),
    conf: view.getBigUint64(o + 8, true),
    exponent: view.getInt32(o + 16, true),
    publishTime: Number(view.getBigInt64(o + 20, true)),
    verified: level === 1,
  }
}

export async function readPriceUpdate(rpc: Rpc, account: Address): Promise<PriceUpdate | null> {
  const { value } = await rpc.getAccountInfo(account, { encoding: 'base64', commitment: 'confirmed' }).send()
  if (!value) return null
  return decodePriceUpdateV2(new Uint8Array(getBase64Encoder().encode(value.data[0])))
}
