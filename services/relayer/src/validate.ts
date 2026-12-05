/**
 * Sponsorship policy. A transaction is only co-signed by the relayer when:
 *  - the relayer is the fee payer (account 0) and is referenced by NO instruction
 *    (so it can never be the bettor, a transfer source, or any writable account);
 *  - there are exactly two signers: relayer (fee payer) + the player;
 *  - every instruction targets the PORPS program or ComputeBudget, with one
 *    PORPS instruction from the allowlist (open_position / open_moonshot / open_lucky /
 *    reveal_lucky / settle_position / refund_expired);
 *  - compute limit / price are within caps and there are no address lookup tables;
 *  - the player's signature is already present and valid (wallet signs first).
 */
import {
  getCompiledTransactionMessageDecoder,
  getPublicKeyFromAddress,
  getTransactionDecoder,
  verifySignature,
  type Address,
  type SignatureBytes,
  type Transaction,
} from '@solana/kit'
import {
  getOpenLuckyInstructionDataDecoder,
  getOpenMoonshotInstructionDataDecoder,
  getOpenPositionInstructionDataDecoder,
  OPEN_LUCKY_DISCRIMINATOR,
  OPEN_MOONSHOT_DISCRIMINATOR,
  OPEN_POSITION_DISCRIMINATOR,
  REFUND_EXPIRED_DISCRIMINATOR,
  REVEAL_LUCKY_DISCRIMINATOR,
  SETTLE_POSITION_DISCRIMINATOR,
} from './porps'

export const COMPUTE_BUDGET_PROGRAM = 'ComputeBudget111111111111111111111111111111' as Address

export interface Policy {
  feePayer: Address
  programId: Address
  maxComputeUnitLimit: number
  maxComputeUnitPriceMicroLamports: number
  maxInstructions: number
}

export type PorpsIxKind =
  | 'open_position'
  | 'open_moonshot'
  | 'open_lucky'
  | 'reveal_lucky'
  | 'settle_position'
  | 'refund_expired'

export const SPONSORED_KINDS: PorpsIxKind[] = [
  'open_position',
  'open_moonshot',
  'open_lucky',
  'reveal_lucky',
  'settle_position',
  'refund_expired',
]

export interface Validated {
  transaction: Transaction
  kind: PorpsIxKind
  /** The non-relayer signer (the player). */
  player: Address
  /** For open_position: the position PDA and nonce (lets the keeper settle without a history lookup). */
  position?: Address
  nonce?: bigint
  stake?: bigint
  computeUnitLimit?: number
  computeUnitPrice?: bigint
}

export class PolicyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PolicyError'
  }
}

const eq = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  if (a.length < b.length) return false
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false
  return true
}

export async function validateSponsoredTransaction(wire: Uint8Array, policy: Policy): Promise<Validated> {
  let transaction: Transaction
  try {
    transaction = getTransactionDecoder().decode(wire)
  } catch {
    throw new PolicyError('not a valid serialized transaction')
  }
  const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes)
  if (!('instructions' in message)) throw new PolicyError('only legacy or v0 transactions are accepted')
  if ('addressTableLookups' in message && message.addressTableLookups && message.addressTableLookups.length > 0)
    throw new PolicyError('address lookup tables are not allowed')

  const keys = message.staticAccounts
  if (keys[0] !== policy.feePayer) throw new PolicyError(`fee payer must be the relayer ${policy.feePayer}`)
  if (message.header.numSignerAccounts !== 2) throw new PolicyError('exactly two signers required (relayer + player)')
  const player = keys[1]
  if (player === policy.feePayer) throw new PolicyError('player cannot be the relayer')

  const ixs = message.instructions
  if (ixs.length === 0 || ixs.length > policy.maxInstructions) throw new PolicyError('bad instruction count')

  let porpsIx: (typeof ixs)[number] | undefined
  let computeUnitLimit: number | undefined
  let computeUnitPrice: bigint | undefined
  for (const ix of ixs) {
    const program = keys[ix.programAddressIndex]
    const data = ix.data ?? new Uint8Array()
    if ((ix.accountIndices ?? []).includes(0)) throw new PolicyError('relayer may not appear in instruction accounts')
    if (program === COMPUTE_BUDGET_PROGRAM) {
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
      if (data[0] === 2 && data.length === 5) {
        computeUnitLimit = view.getUint32(1, true)
        if (computeUnitLimit > policy.maxComputeUnitLimit) throw new PolicyError('compute unit limit too high')
      } else if (data[0] === 3 && data.length === 9) {
        computeUnitPrice = view.getBigUint64(1, true)
        if (computeUnitPrice > BigInt(policy.maxComputeUnitPriceMicroLamports))
          throw new PolicyError('compute unit price too high')
      } else {
        throw new PolicyError('compute budget instruction not allowed')
      }
      continue
    }
    if (program !== policy.programId) throw new PolicyError(`instruction for program ${program} not allowed`)
    if (porpsIx) throw new PolicyError('only one PORPS instruction per sponsored transaction')
    porpsIx = ix
  }
  if (!porpsIx) throw new PolicyError('no PORPS instruction')

  const data = porpsIx.data ?? new Uint8Array()
  const accts = porpsIx.accountIndices ?? []
  // All open_* instructions share the account order: user, config, position, treasury, price_update, system_program.
  const opener = (kind: PorpsIxKind, args: { nonce: bigint; stake: bigint }): Validated => {
    if (keys[accts[0]] !== player) throw new PolicyError(`${kind} user must be the signing player`)
    return { transaction, kind, player, position: keys[accts[2]], nonce: args.nonce, stake: args.stake }
  }
  let result: Validated
  if (eq(data, OPEN_POSITION_DISCRIMINATOR)) {
    result = opener('open_position', getOpenPositionInstructionDataDecoder().decode(data))
  } else if (eq(data, OPEN_MOONSHOT_DISCRIMINATOR)) {
    result = opener('open_moonshot', getOpenMoonshotInstructionDataDecoder().decode(data))
  } else if (eq(data, OPEN_LUCKY_DISCRIMINATOR)) {
    result = opener('open_lucky', getOpenLuckyInstructionDataDecoder().decode(data))
  } else if (eq(data, REVEAL_LUCKY_DISCRIMINATOR)) {
    // Accounts: revealer (signer), position, slot_hashes.
    if (keys[accts[0]] !== player) throw new PolicyError('reveal_lucky revealer must be the signing player')
    result = { transaction, kind: 'reveal_lucky', player, position: keys[accts[1]] }
  } else if (eq(data, SETTLE_POSITION_DISCRIMINATOR)) {
    result = { transaction, kind: 'settle_position', player }
  } else if (eq(data, REFUND_EXPIRED_DISCRIMINATOR)) {
    result = { transaction, kind: 'refund_expired', player }
  } else {
    throw new PolicyError('PORPS instruction not in the sponsorship allowlist')
  }

  // Wallet signs first: the player's signature must be present and valid, the relayer slot empty.
  const sigs = transaction.signatures
  if (sigs[policy.feePayer]) throw new PolicyError('relayer signature slot must be empty')
  const playerSig = sigs[player]
  if (!playerSig) throw new PolicyError('player signature missing (wallet must sign before the relayer)')
  const pk = await getPublicKeyFromAddress(player)
  if (!(await verifySignature(pk, playerSig as SignatureBytes, transaction.messageBytes)))
    throw new PolicyError('player signature invalid')

  return { ...result, computeUnitLimit, computeUnitPrice }
}

