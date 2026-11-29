/** Small chain helpers for the Byte game: polling confirmation (no websockets, works on Vercel), transfers, memo, keys. */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import {
  appendTransactionMessageInstructions,
  createKeyPairSignerFromPrivateKeyBytes,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  AccountRole,
  type Address,
  type Instruction,
  type KeyPairSigner,
  type Signature,
} from '@solana/kit'
import { rpc } from './rpc'
import { runSecret } from './config'

export const SYSTEM_PROGRAM = '11111111111111111111111111111111' as Address
export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr' as Address
export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`
export const explorerAddress = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`

export class ChainError extends Error {}

export async function sendAndConfirm(payer: KeyPairSigner, ixs: Instruction[], timeoutMs = 9_000): Promise<Signature> {
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  const tx = await signTransactionMessageWithSigners(message)
  const sig = getSignatureFromTransaction(tx)
  try {
    await rpc
      .sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 3n })
      .send()
  } catch (e) {
    throw new ChainError(simulationReason(e))
  }
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    const { value } = await rpc.getSignatureStatuses([sig]).send()
    const s = value[0]
    if (s?.err) throw new ChainError(`transaction failed: ${JSON.stringify(s.err, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}`)
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return sig
    await new Promise((r) => setTimeout(r, 400))
  }
  // Sent but not yet confirmed: callers re-derive from chain on the next read, so this is safe to report.
  return sig
}

function simulationReason(e: unknown): string {
  const err = e as { context?: { logs?: string[] }; cause?: { context?: { logs?: string[] } }; message?: string }
  const logs = err.context?.logs ?? err.cause?.context?.logs ?? []
  const anchor = logs.find((l) => l.includes('Error Code:') || l.includes('Error Message:'))
  const inUse = logs.find((l) => l.includes('already in use'))
  return (anchor ?? inUse ?? err.message ?? String(e)).slice(0, 300)
}

export function transferIx(from: KeyPairSigner, to: Address, lamports: bigint): Instruction {
  const data = new Uint8Array(12)
  const v = new DataView(data.buffer)
  v.setUint32(0, 2, true)
  v.setBigUint64(4, lamports, true)
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [
      { address: from.address, role: AccountRole.WRITABLE_SIGNER, signer: from } as never,
      { address: to, role: AccountRole.WRITABLE },
    ],
    data,
  }
}

export function memoIx(text: string): Instruction {
  return { programAddress: MEMO_PROGRAM, accounts: [], data: new TextEncoder().encode(text) }
}

// ── run identity ──────────────────────────────────────────────────────────────
// runId = "r" + base36(unix seconds) + 10 hex chars. The run's wallet key is HMAC(secret, runId):
// the server can always re-derive it (settle, sweep abandoned runs), nothing is stored.
// apiKey = runId + "." + HMAC tag, so only the holder of the apiKey can place calls.

export function newRunId(): string {
  return `r${Math.floor(Date.now() / 1000).toString(36)}${randomBytes(5).toString('hex')}`
}
export const RUN_ID_RE = /^r[0-9a-z]{6,8}[0-9a-f]{10}$/
export function runCreatedAt(runId: string): number {
  return parseInt(runId.slice(1, runId.length - 10), 36)
}
const hmac = (label: string, runId: string) => createHmac('sha256', runSecret()).update(`${label}:${runId}`).digest()

export function apiKeyFor(runId: string): string {
  return `${runId}.${hmac('key', runId).subarray(0, 18).toString('base64url')}`
}
export function runIdFromApiKey(apiKey: string): string | null {
  const [runId, tag] = apiKey.split('.')
  if (!runId || !tag || !RUN_ID_RE.test(runId)) return null
  const want = Buffer.from(apiKeyFor(runId).split('.')[1])
  const got = Buffer.from(tag)
  return want.length === got.length && timingSafeEqual(want, got) ? runId : null
}
export function runSigner(runId: string): Promise<KeyPairSigner> {
  return createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(hmac('seed', runId)))
}
