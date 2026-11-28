/**
 * The Position PDA is seeded by (user, nonce) but the nonce is not stored in the
 * account, and settle/refund need it as an argument. We learn it either from the
 * relayer (it sees every sponsored open_position) or, for direct opens, from the
 * position's creation transaction.
 */
import {
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  type Address,
  type Signature,
} from '@solana/kit'
import { findPositionPda, getOpenPositionInstructionDataDecoder, OPEN_POSITION_DISCRIMINATOR, SOLGO_PROGRAM_ADDRESS } from './solgo'
import type { Rpc } from './rpc'

const cache = new Map<string, bigint>()

export function rememberNonce(position: Address, nonce: bigint) {
  cache.set(position, nonce)
}

const startsWith = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false
  return a.length >= b.length
}

export async function resolveNonce(rpc: Rpc, position: Address, user: Address): Promise<bigint | null> {
  const hit = cache.get(position)
  if (hit !== undefined) return hit
  const sigs = await rpc.getSignaturesForAddress(position, { limit: 25, commitment: 'confirmed' }).send()
  // Oldest first: the creating transaction is the earliest one.
  for (const s of [...sigs].reverse()) {
    if (s.err) continue
    const tx = await rpc
      .getTransaction(s.signature as Signature, {
        encoding: 'base64',
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed',
      })
      .send()
    if (!tx) continue
    const wire = new Uint8Array(getBase64Encoder().encode(tx.transaction[0]))
    const msg = getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(wire).messageBytes)
    if (!('instructions' in msg)) continue
    for (const ix of msg.instructions) {
      if (msg.staticAccounts[ix.programAddressIndex] !== SOLGO_PROGRAM_ADDRESS) continue
      const data = ix.data
      if (!data || !startsWith(data, OPEN_POSITION_DISCRIMINATOR)) continue
      const { nonce } = getOpenPositionInstructionDataDecoder().decode(data)
      const [pda] = await findPositionPda({ user, nonce })
      if (pda === position) {
        cache.set(position, nonce)
        return nonce
      }
    }
  }
  return null
}
