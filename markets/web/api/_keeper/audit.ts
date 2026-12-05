// GENERATED from markets/keeper/src/audit.ts by scripts/sync-keeper.sh. Edit the original.
import { PublicKey, TransactionInstruction } from '@solana/web3.js'

export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')

/**
 * Porps audit records are SPL Memo instructions inside the same transaction as the
 * pm-AMM instruction they describe (market open or resolve), so the record and the
 * action land atomically and can be found from the market account's history.
 */
export interface OpenRecord {
  p: 'porps'
  v: 1
  t: 'open'
  a?: string // asset symbol (absent = SOL, for the first markets)
  m: string // market PDA
  h: string // horizon label
  feed: string // Pyth PriceUpdateV2 account
  fid: string // Pyth feed id (hex)
  px: string // raw Pyth price
  ex: number // exponent
  pt: number // publish time of the print used
  c?: string // raw Pyth confidence (same exponent)
  k: string // strike in USD at the asset's decimals (YES wins if the settle print is >= k)
  end: number // market end unix ts
  r?: string // porps_resolver program id, when the market was opened through it
}
export interface ResolveRecord {
  p: 'porps'
  v: 1
  t: 'resolve'
  a?: string
  m: string
  feed: string
  fid: string
  px: string
  ex: number
  pt: number
  c?: string
  s: string // settle price in USD at the asset's decimals
  k: string
  end: number
  w: 'yes' | 'no'
  stale?: true // no print at or after expiry within the grace window; latest print used
  r?: string // porps_resolver program id, when settled through it
  audit?: string // its Audit PDA for this market
}

export function memoIx(record: OpenRecord | ResolveRecord, signer: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
    data: Buffer.from(JSON.stringify(record), 'utf8'),
  })
}
