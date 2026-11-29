/**
 * RPC for the Byte game: BYTE_RPC_URL (falls back to RPC_URL, then public devnet), with retry + backoff on
 * HTTP 429 / 5xx / network errors, because the public devnet endpoint rate-limits shared Vercel IPs.
 */
import { createDefaultRpcTransport, createSolanaRpcFromTransport, type RpcTransport } from '@solana/kit'

const url = process.env.BYTE_RPC_URL ?? process.env.RPC_URL ?? 'https://api.devnet.solana.com'
const base = createDefaultRpcTransport({ url })

const retrying: RpcTransport = (async (req: Parameters<RpcTransport>[0]) => {
  let last: unknown
  for (let i = 0; i < 4; i++) {
    try {
      return await base(req)
    } catch (e) {
      last = e
      const msg = String(e)
      if (!/429|Too Many|50[0-9]|fetch failed|ECONNRESET|ETIMEDOUT|socket/i.test(msg)) throw e
      await new Promise((r) => setTimeout(r, 250 * 2 ** i + Math.random() * 200))
    }
  }
  throw last
}) as RpcTransport

export const rpc = createSolanaRpcFromTransport(retrying)
