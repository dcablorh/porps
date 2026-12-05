import type { Connection } from '@solana/web3.js'
import { ASSETS } from './assets'

export interface PythPrint { usd: number; conf: number; publishTime: number; raw: bigint; expo: number }

export function decodePrint(data: Uint8Array): PythPrint {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let o = 8 + 32
  o += data[o] === 1 ? 1 : 2
  o += 32
  const raw = v.getBigInt64(o, true)
  const conf = Number(v.getBigUint64(o + 8, true))
  const expo = v.getInt32(o + 16, true)
  return { usd: Number(raw) * 10 ** expo, conf: conf * 10 ** expo, publishTime: Number(v.getBigInt64(o + 20, true)), raw, expo }
}

/** Latest Pyth print for every listed asset, in one RPC call. */
export async function readPrints(conn: Connection): Promise<Record<string, PythPrint>> {
  const infos = await conn.getMultipleAccountsInfo(ASSETS.map((a) => a.account), 'confirmed')
  const out: Record<string, PythPrint> = {}
  ASSETS.forEach((a, i) => { const d = infos[i]?.data; if (d) out[a.symbol] = decodePrint(d) })
  return out
}
