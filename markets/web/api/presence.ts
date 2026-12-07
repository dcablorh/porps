/**
 * Visit heartbeat (devnet only). The web app calls this when someone opens Porps and every minute while the tab is
 * visible. It records the visit ON CHAIN as a memo "porps-presence v1" signed by the sponsor wallet (7eEYMW...), so the
 * box keeper and the serverless keeper both see it. Short rounds (5m, 15m) are only opened while a visit is recent,
 * which saves the ~0.028 SOL rent each market costs. At most one memo per PRESENCE_MIN_GAP_SECS (default 120 s),
 * no matter how many visitors, so the heartbeat itself costs ~0.000005 SOL per memo.
 */
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js'
import bs58 from 'bs58'

const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com'
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
const GAP = Number(process.env.PRESENCE_MIN_GAP_SECS || 120)
let lastWrite = 0

function sponsor(): Keypair {
  const raw = (process.env.PORPS_SPONSOR_KEY || '').trim()
  if (!raw) throw new Error('not configured')
  return Keypair.fromSecretKey(raw.startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw))
}

type Res = { setHeader(k: string, v: string): void; status(n: number): { json(b: unknown): void } }

export default async function handler(req: { method?: string }, res: Res) {
  res.setHeader('cache-control', 'no-store')
  if (/mainnet/i.test(RPC)) return res.status(503).json({ error: 'devnet only' })
  try {
    const kp = sponsor()
    const conn = new Connection(RPC, 'confirmed')
    const now = Math.floor(Date.now() / 1000)
    const sigs = await conn.getSignaturesForAddress(kp.publicKey, { limit: 40 }, 'confirmed')
    const hit = sigs.find((s) => !s.err && s.memo && /porps-presence v1/.test(s.memo))
    const last = Math.max(hit?.blockTime || 0, lastWrite)
    if (req.method !== 'POST') return res.status(200).json({ lastVisit: last || null, ageSecs: last ? now - last : null })
    if (now - last < GAP) return res.status(200).json({ ok: true, recorded: false, lastVisit: last })
    lastWrite = now
    const tx = new Transaction().add(new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }], data: Buffer.from('porps-presence v1', 'utf8') }))
    const signature = await conn.sendTransaction(tx, [kp])
    return res.status(200).json({ ok: true, recorded: true, signature })
  } catch (e) {
    return res.status(503).json({ ok: false, error: String((e as Error).message || e).slice(0, 120) })
  }
}
