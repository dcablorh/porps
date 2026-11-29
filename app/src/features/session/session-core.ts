/**
 * Session wallet core (no React / RN imports, so the devnet script can use it too).
 *
 * A session is an ephemeral ed25519 key that lives on the device. The main wallet funds it
 * once (the only wallet prompt), then every bet is signed locally by the session key and the
 * relayer co-signs as fee payer. Positions, payouts and refunds belong to the session key;
 * ending the session sweeps its lamports back to the main wallet.
 *
 * Signing uses @noble/curves (pure JS) instead of WebCrypto Ed25519, so it works the same in
 * Hermes, on the web and in Node.
 */
import { ed25519 } from '@noble/curves/ed25519.js'
import {
  AccountRole,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getAddressDecoder,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  getBase64Decoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
  type Signature,
  type SignatureBytes,
  type Transaction,
  type TransactionPartialSigner,
} from '@solana/kit'

export const LAMPORTS_PER_SOL = 1_000_000_000n
/** Budget presets in SOL (devnet play money). */
export const SESSION_BUDGETS_SOL = [0.1, 0.25, 0.5, 1] as const
export const DEFAULT_SESSION_BUDGET_SOL = 0.25
/**
 * Extra lamports sent with the budget: keeps the session key rent-exempt (890,880 lamports for a
 * system account) and pays position-account rent while rounds are open (refunded on close),
 * plus the direct-send fallback fee if the relayer is down.
 */
export const SESSION_RENT_BUFFER_LAMPORTS = 10_000_000n
export const BASE_FEE_LAMPORTS = 5_000n
export const SYSTEM_PROGRAM = '11111111111111111111111111111111' as Address

export const solToLamports = (sol: number) => BigInt(Math.round(sol * 1e9))
export const lamportsToSol = (l: bigint | number) => Number(l) / 1e9

export interface SessionSigner extends TransactionPartialSigner {
  /** The 32-byte ed25519 seed. Keep it in secure storage only. */
  readonly seed: Uint8Array
}

export function newSessionSeed(): Uint8Array {
  return ed25519.utils.randomSecretKey()
}

export function sessionSignerFromSeed(seed: Uint8Array): SessionSigner {
  if (seed.length !== 32) throw new Error('session seed must be 32 bytes')
  const address = getAddressDecoder().decode(ed25519.getPublicKey(seed))
  return Object.freeze({
    address,
    seed,
    signTransactions: async (txs: readonly Transaction[]) =>
      txs.map((tx) => Object.freeze({ [address]: ed25519.sign(tx.messageBytes as unknown as Uint8Array, seed) as SignatureBytes })),
  }) as SessionSigner
}

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
export const fromHex = (h: string) => new Uint8Array((h.match(/.{2}/g) ?? []).map((x) => parseInt(x, 16)))

/** SystemProgram.transfer (instruction index 2, u64 lamports). */
export function transferSolInstruction(from: Address, to: Address, lamports: bigint): Instruction {
  const data = new Uint8Array(12)
  const view = new DataView(data.buffer)
  view.setUint32(0, 2, true)
  view.setBigUint64(4, lamports, true)
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [
      { address: from, role: AccountRole.WRITABLE_SIGNER },
      { address: to, role: AccountRole.WRITABLE },
    ],
    data,
  }
}

/** Lamports the main wallet sends to start a session with this budget. */
export const sessionFundingLamports = (budgetLamports: bigint) => budgetLamports + SESSION_RENT_BUFFER_LAMPORTS

/** Everything except the network fee of the sweep transaction itself (the key may go to 0). */
export const sweepableLamports = (balance: bigint) => (balance > BASE_FEE_LAMPORTS ? balance - BASE_FEE_LAMPORTS : 0n)

type Rpc = {
  getLatestBlockhash: () => { send: () => Promise<{ value: { blockhash: string; lastValidBlockHeight: bigint } }> }
  sendTransaction: (wire: never, cfg: { encoding: 'base64'; preflightCommitment?: 'confirmed' }) => { send: () => Promise<string> }
  getSignatureStatuses: (sigs: never[]) => { send: () => Promise<{ value: ({ confirmationStatus?: string | null; err: unknown } | null)[] }> }
}

async function signWith(signers: TransactionPartialSigner[], tx: Transaction): Promise<Transaction> {
  let out: Transaction = tx
  for (const s of signers) {
    const [sigs] = await s.signTransactions([out as never])
    out = { ...out, signatures: Object.freeze({ ...out.signatures, ...sigs }) } as Transaction
  }
  return out
}

/** Build + locally sign a tx whose fee payer is `feePayer` (relayer or the session itself). */
export async function buildSigned(
  rpc: Rpc,
  feePayer: Address,
  instructions: Instruction[],
  signers: TransactionPartialSigner[],
): Promise<{ wire: string; transaction: Transaction }> {
  const { value: blockhash } = await rpc.getLatestBlockhash().send()
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash as never, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  )
  const transaction = await signWith(signers, compileTransaction(message) as Transaction)
  return { wire: getBase64EncodedWireTransaction(transaction), transaction }
}

/** Send a fully signed tx and poll until confirmed (no websocket needed). */
export async function sendAndConfirmWire(rpc: Rpc, wire: string, timeoutMs = 60_000): Promise<Signature> {
  const sig = (await rpc.sendTransaction(wire as never, { encoding: 'base64', preflightCommitment: 'confirmed' }).send()) as Signature
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    const { value } = await rpc.getSignatureStatuses([sig as never]).send()
    const st = value[0]
    if (st?.err) throw new Error(`transaction ${sig} failed: ${JSON.stringify(st.err, (_, v) => (typeof v === 'bigint' ? v.toString() : v))}`)
    if (st && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized')) return sig
    await new Promise((r) => setTimeout(r, 800))
  }
  throw new Error(`timed out confirming ${sig}`)
}

/** First signature of a signed wire tx (base58), handy before submission. */
export function wireSignature(transaction: Transaction, signer: Address): string {
  const s = transaction.signatures[signer]
  return s ? getBase58Decoder().decode(s) : ''
}

export { getBase64Decoder }
