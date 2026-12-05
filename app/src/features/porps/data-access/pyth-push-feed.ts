import { address, getBase64Encoder, type Address } from '@solana/kit'

/**
 * Pyth push-feed (PriceUpdateV2) account for SOL/USD, maintained by Pyth on
 * devnet and mainnet (owner: Pyth receiver program rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ).
 * Feed id 0xef0d8b6f…b56d. This is the account the program reads at open and settle.
 */
export const SOL_USD_PUSH_FEED: Address = address('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE')
export const SOL_USD_FEED_ID_HEX = 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d'

export interface PushFeedPrice {
  /** Raw integer price in feed units (multiply by 10^exponent for USD). */
  price: bigint
  conf: bigint
  exponent: number
  publishTime: number
}

/** Decode a PriceUpdateV2 account (Anchor discriminator + write authority + verification level + message). */
export function decodePriceUpdateV2(data: Uint8Array): PushFeedPrice {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let o = 8 + 32
  const verificationLevel = data[o]
  o += verificationLevel === 1 ? 1 : 2 // Full = 1 byte, Partial { num_signatures } = 2 bytes
  o += 32 // feed id
  const price = view.getBigInt64(o, true)
  const conf = view.getBigUint64(o + 8, true)
  const exponent = view.getInt32(o + 16, true)
  const publishTime = Number(view.getBigInt64(o + 20, true))
  return { price, conf, exponent, publishTime }
}

type RpcLike = {
  getAccountInfo: (
    a: Address,
    c: { encoding: 'base64' },
  ) => { send: () => Promise<{ value: { data: readonly [string, string] } | null }> }
}

export async function fetchPushFeedPrice(rpc: RpcLike, feed: Address = SOL_USD_PUSH_FEED): Promise<PushFeedPrice> {
  const { value } = await rpc.getAccountInfo(feed, { encoding: 'base64' }).send()
  if (!value) throw new Error(`Pyth push feed ${feed} not found on this cluster`)
  return decodePriceUpdateV2(new Uint8Array(getBase64Encoder().encode(value.data[0])))
}
