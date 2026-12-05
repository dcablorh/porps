import type { Connection } from '@solana/web3.js'
import { PYTH_SOL_USD } from './config'

export interface PythPrint { usd: number; publishTime: number }

export function decodePrint(data: Uint8Array): PythPrint {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let o = 8 + 32
  o += data[o] === 1 ? 1 : 2
  o += 32
  const price = Number(v.getBigInt64(o, true))
  const expo = v.getInt32(o + 16, true)
  return { usd: price * 10 ** expo, publishTime: Number(v.getBigInt64(o + 20, true)) }
}

export async function readSolUsd(conn: Connection): Promise<PythPrint | null> {
  const info = await conn.getAccountInfo(PYTH_SOL_USD, 'confirmed')
  return info ? decodePrint(info.data) : null
}
