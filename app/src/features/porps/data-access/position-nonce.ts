/**
 * The Position PDA is seeded by (user, nonce) but the nonce isn't stored in the
 * account; settle/refund need it. Recover it from the position's creating tx.
 */
import {
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  type Address,
  type Rpc,
  type GetSignaturesForAddressApi,
  type GetTransactionApi,
  type Signature,
} from '@solana/kit'
import {
  findPositionPda,
  getOpenPositionInstructionDataDecoder,
  OPEN_POSITION_DISCRIMINATOR,
  SOLGO_PROGRAM_ADDRESS,
} from '@project/anchor'

const cache = new Map<string, bigint>()

export function rememberNonce(position: Address, nonce: bigint) {
  cache.set(position, nonce)
}

const startsWith = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  if (a.length < b.length) return false
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false
  return true
}

export async function resolvePositionNonce(
  rpc: Rpc<GetSignaturesForAddressApi & GetTransactionApi>,
  position: Address,
  user: Address,
): Promise<bigint> {
  const hit = cache.get(position)
  if (hit !== undefined) return hit
  const sigs = await rpc.getSignaturesForAddress(position, { limit: 25 }).send()
  for (const s of [...sigs].reverse()) {
    if (s.err) continue
    const tx = await rpc
      .getTransaction(s.signature as Signature, { encoding: 'base64', maxSupportedTransactionVersion: 0 })
      .send()
    if (!tx) continue
    const wire = new Uint8Array(getBase64Encoder().encode(tx.transaction[0]))
    const msg = getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(wire).messageBytes)
    if (!('instructions' in msg)) continue
    for (const ix of msg.instructions) {
      if (msg.staticAccounts[ix.programAddressIndex] !== SOLGO_PROGRAM_ADDRESS) continue
      if (!ix.data || !startsWith(ix.data, OPEN_POSITION_DISCRIMINATOR)) continue
      const { nonce } = getOpenPositionInstructionDataDecoder().decode(ix.data)
      const [pda] = await findPositionPda({ user, nonce })
      if (pda === position) {
        cache.set(position, nonce)
        return nonce
      }
    }
  }
  throw new Error('could not find the transaction that opened this position')
}
