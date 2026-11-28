import { AccountRole, getStructEncoder, getU32Encoder, getU64Encoder, address, type Address, type Instruction, type TransactionSigner } from '@solana/kit'

const SYSTEM_PROGRAM = address('11111111111111111111111111111111')

/** Minimal System Program transfer (avoids adding @solana-program/system as a dependency). */
export function getTransferSolInstruction(from: TransactionSigner, to: Address, amount: bigint): Instruction {
  const data = getStructEncoder([
    ['ix', getU32Encoder()],
    ['amount', getU64Encoder()],
  ]).encode({ ix: 2, amount })
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [
      { address: from.address, role: AccountRole.WRITABLE_SIGNER, signer: from } as never,
      { address: to, role: AccountRole.WRITABLE },
    ],
    data: new Uint8Array(data),
  }
}
