/**
 * Porps gas drip (devnet only). Sends a small amount of devnet SOL to a play wallet that has almost
 * none, right before its first trade, so it can pay network fees and open its share accounts.
 * The sponsor key comes from the PORPS_SPONSOR_KEY env var (base58 or JSON array) and is never in the repo.
 *
 * Limits are enforced from the sponsor's own on-chain history, so they hold across serverless
 * instances and cold starts: every drip carries a memo "porps-gas v1 w=<wallet> i=<ip hash>".
 *   - one drip per wallet per 24 h, one drip per IP per 24 h (the IP is salted and hashed, never stored raw)
 *   - at most GAS_MAX_PER_HOUR drips per hour and GAS_MAX_PER_DAY per day across everyone
 *   - nothing is sent if the sponsor would drop below GAS_RESERVE_SOL
 */
import { createHash } from 'crypto'
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js'
import bs58 from 'bs58'

const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com'
const DRIP = Number(process.env.GAS_DRIP_SOL || 0.01)
const MAX_PER_HOUR = Number(process.env.GAS_MAX_PER_HOUR || 6)
const MAX_PER_DAY = Number(process.env.GAS_MAX_PER_DAY || 40)
const RESERVE = Number(process.env.GAS_RESERVE_SOL || 0.005)
const MAX_BALANCE = 0.004
const DAY = 86_400, HOUR = 3_600
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
const TAG = /porps-gas v1 w=(\w+) i=(\w+)/
const recent = new Map<string, number>() // per-instance guard against double clicks while a drip confirms

function sponsor(): Keypair {
  const raw = (process.env.PORPS_SPONSOR_KEY || '').trim()
  return Keypair.fromSecretKey(raw.startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw))
}
const ipHash = (ip: string, kp: Keypair) => createHash('sha256').update(Buffer.from(kp.secretKey.slice(0, 32))).update('|' + ip).digest('hex').slice(0, 16)

/** Drips sent in the last 24 h, read from the sponsor's signatures (memo field included, one RPC call). */
async function dripsToday(conn: Connection, who: PublicKey) {
  const now = Math.floor(Date.now() / 1000)
  const out: { w: string; i: string; t: number }[] = []
  let before: string | undefined
  for (let page = 0; page < 5; page++) {
    const sigs = await conn.getSignaturesForAddress(who, { limit: 1000, before }, 'confirmed')
    for (const s of sigs) {
      const t = s.blockTime ?? now
      if (now - t > DAY) return out
      const m = s.memo && !s.err ? TAG.exec(s.memo) : null
      if (m) out.push({ w: m[1], i: m[2], t })
    }
    if (sigs.length < 1000) break
    before = sigs[sigs.length - 1].signature
  }
  return out
}

type Req = { method?: string; body?: unknown; headers: Record<string, string | string[] | undefined> }
type Res = { setHeader(k: string, v: string): void; status(n: number): { json(b: unknown): void } }

export default async function handler(req: Req, res: Res) {
  res.setHeader('cache-control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  if (/mainnet/i.test(RPC)) return res.status(503).json({ error: 'devnet only' })
  let body: { wallet?: string } | undefined
  try { body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as { wallet?: string } | undefined } catch { body = undefined }
  let to: PublicKey
  try { to = new PublicKey(body?.wallet || '') } catch { return res.status(400).json({ error: 'bad wallet' }) }
  const wallet = to.toBase58()
  const ip = String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || 'unknown').trim()
  try {
    const kp = sponsor()
    const ih = ipHash(ip, kp)
    for (const k of [wallet, ih]) if (Date.now() - (recent.get(k) || 0) < 10 * 60_000) return res.status(429).json({ error: 'Fee top-up already sent. One per wallet per day.' })
    const conn = new Connection(RPC, 'confirmed')
    const [bal, sponsorBal, drips] = await Promise.all([conn.getBalance(to), conn.getBalance(kp.publicKey), dripsToday(conn, kp.publicKey)])
    if (bal >= MAX_BALANCE * LAMPORTS_PER_SOL) return res.status(200).json({ ok: true, sol: 0 })
    const now = Math.floor(Date.now() / 1000)
    if (drips.some((d) => d.w === wallet)) return res.status(429).json({ error: 'Fee top-up already sent to this wallet today. One per wallet per day.' })
    if (drips.some((d) => d.i === ih)) return res.status(429).json({ error: 'Fee top-up already sent to your network today. One per day.' })
    const lastHour = drips.filter((d) => now - d.t < HOUR)
    if (lastHour.length >= MAX_PER_HOUR) {
      const wait = Math.max(1, Math.ceil((HOUR - (now - Math.min(...lastHour.map((d) => d.t)))) / 60))
      return res.status(429).json({ error: `Fee top-ups are busy. Try again in about ${wait} min.` })
    }
    if (drips.length >= MAX_PER_DAY) return res.status(429).json({ error: 'Fee top-ups are used up for today. Try again tomorrow.' })
    const lamports = Math.round(DRIP * LAMPORTS_PER_SOL)
    if (sponsorBal - lamports < RESERVE * LAMPORTS_PER_SOL) return res.status(503).json({ error: 'Fee top-up unavailable right now' })
    const tx = new Transaction().add(
      SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: to, lamports }),
      new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(`porps-gas v1 w=${wallet} i=${ih}`, 'utf8') }),
    )
    recent.set(wallet, Date.now()); recent.set(ih, Date.now())
    const signature = await conn.sendTransaction(tx, [kp])
    return res.status(200).json({ ok: true, signature, sol: DRIP })
  } catch (e) {
    return res.status(503).json({ error: 'Fee top-up unavailable right now', detail: String((e as Error).message || e).slice(0, 120) })
  }
}
