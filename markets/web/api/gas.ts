/**
 * Porps gas drip (devnet only). Sends a small amount of devnet SOL to a play wallet that has
 * almost none, so it can pay network fees and open its share accounts. The sponsor key comes
 * from the PORPS_SPONSOR_KEY env var (base58 or JSON array) and is never in the repo.
 */
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from '@solana/web3.js'
import bs58 from 'bs58'

const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com'
const DRIP = Number(process.env.GAS_DRIP_SOL || 0.01)
const MAX_BALANCE = 0.004
const seen = new Map<string, number>()

function sponsor(): Keypair {
  const raw = process.env.PORPS_SPONSOR_KEY || ''
  return Keypair.fromSecretKey(raw.trim().startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw.trim()))
}

export default async function handler(req: { method?: string; body?: unknown; headers: Record<string, string | string[] | undefined> }, res: { status(n: number): { json(b: unknown): void } }) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  if (/mainnet/i.test(RPC)) return res.status(503).json({ error: 'devnet only' })
  const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as { wallet?: string } | undefined
  let to: PublicKey
  try { to = new PublicKey(body?.wallet || '') } catch { return res.status(400).json({ error: 'bad wallet' }) }
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0]
  const key = `${ip}|${to.toBase58()}`
  if (Date.now() - (seen.get(key) || 0) < 30 * 60_000) return res.status(429).json({ error: 'Fee top-up already sent, try again later' })
  try {
    const conn = new Connection(RPC, 'confirmed')
    const bal = await conn.getBalance(to)
    if (bal >= MAX_BALANCE * LAMPORTS_PER_SOL) return res.status(200).json({ ok: true, sol: 0 })
    const kp = sponsor()
    const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: to, lamports: Math.round(DRIP * LAMPORTS_PER_SOL) }))
    const signature = await conn.sendTransaction(tx, [kp])
    seen.set(key, Date.now())
    return res.status(200).json({ ok: true, signature, sol: DRIP })
  } catch (e) {
    return res.status(503).json({ error: 'Fee top-up unavailable right now', detail: String((e as Error).message || e).slice(0, 120) })
  }
}
