import { PublicKey, SystemProgram, type TransactionInstruction } from '@solana/web3.js'
import { NATIVE_MINT, createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction, createSyncNativeInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token'

/** SOL markets hold wrapped SOL. Wrap exactly the stake before a buy; unwrap everything after a sell or claim. */
export const wsolAta = (owner: PublicKey) => getAssociatedTokenAddressSync(NATIVE_MINT, owner)
export function wrapIxs(owner: PublicKey, lamports: number): TransactionInstruction[] {
  const ata = wsolAta(owner)
  return [
    createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, NATIVE_MINT),
    SystemProgram.transfer({ fromPubkey: owner, toPubkey: ata, lamports }),
    createSyncNativeInstruction(ata),
  ]
}
export const unwrapIx = (owner: PublicKey) => createCloseAccountInstruction(wsolAta(owner), owner, owner)
