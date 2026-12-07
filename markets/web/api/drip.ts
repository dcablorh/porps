/**
 * Porps mUSDC drip (devnet only). When the shared pm-AMM faucet is at its daily cap,
 * this sends a modest amount of mock USDC from a team drip wallet so a new player can
 * still place a first bet. The drip key comes from PORPS_DRIP_KEY (base58 or JSON array)
 * and is never in the repo.
 *
 * Limits are enforced from the drip wallet's on-chain history (memo
 * "porps-drip v1 w=<wallet> i=<ip hash>"):
 *   - one drip per wallet per 24 h, at most DRIP_MAX_PER_IP per IP per 24 h (IP is salted and hashed; higher than 1 because many phones share a carrier NAT)
 *   - at most DRIP_MAX_PER_HOUR and DRIP_MAX_PER_DAY across everyone
 *   - nothing is sent if the wallet would drop below DRIP_RESERVE_MUSDC
 * The drip wallet also pays to create the player's mUSDC account if needed, so a
 * 0.01 SOL burner still has enough left for an outcome-token account and fees.
 */
import { createHash } from 'crypto'
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js'
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token'
import bs58 from 'bs58'

const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com'
const MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ')
const DRIP = Number(process.env.DRIP_MUSDC || 100)
const RESERVE = Number(process.env.DRIP_RESERVE_MUSDC || 0)
/** Smallest drip worth sending (enough for a couple of bets); below this the drip reports empty. */
const MIN_SEND = Number(process.env.DRIP_MIN_MUSDC || 20)
const sendable = (stock: number) => Math.min(DRIP, Math.floor(stock - RESERVE))
const MAX_PER_HOUR = Number(process.env.DRIP_MAX_PER_HOUR || 10)
const MAX_PER_DAY = Number(process.env.DRIP_MAX_PER_DAY || 40)
const MAX_PER_IP = Number(process.env.DRIP_MAX_PER_IP || 8)
const SKIP_IF_HAS = 5
const DAY = 86_400, HOUR = 3_600
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
const TAG = /porps-drip v1 w=(\w+) i=(\w+)/
const recent = new Map<string, number>()

function dripKey(): Keypair {
  const raw = (process.env.PORPS_DRIP_KEY || '').trim()
  if (!raw) throw new Error('not configured')
  return Keypair.fromSecretKey(raw.startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw))
}
const ipHash = (ip: string, kp: Keypair) => createHash('sha256').update(Buffer.from(kp.secretKey.slice(0, 32))).update('|' + ip).digest('hex').slice(0, 16)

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

async function tokenUi(conn: Connection, owner: PublicKey, allowOffCurve = false) {
  const ata = getAssociatedTokenAddressSync(MINT, owner, allowOffCurve)
  let err: unknown
  for (let i = 0; i < 3; i++) {
    try {
      const b = await conn.getTokenAccountBalance(ata)
      return Number(b.value.uiAmount ?? 0)
    } catch (e) {
      // A missing token account is a real zero; anything else (429, timeout) must not read as "empty".
      if (/could not find account|invalid param/i.test(String((e as Error)?.message || e))) return 0
      err = e
      await new Promise((r) => setTimeout(r, 300 * 2 ** i))
    }
  }
  throw err
}

type Req = { method?: string; body?: unknown; headers: Record<string, string | string[] | undefined> }
type Res = { setHeader(k: string, v: string): void; status(n: number): { json(b: unknown): void } }

export default async function handler(req: Req, res: Res) {
  res.setHeader('cache-control', 'no-store')
  if (req.method === 'GET') {
    // Public, read-only: how much the backup drip sends and whether it can send right now.
    try {
      const kp = dripKey()
      const conn = new Connection(RPC, 'confirmed')
      const stock = await tokenUi(conn, kp.publicKey)
      const amt = sendable(stock)
      return res.status(200).json({ usdc: amt >= MIN_SEND ? amt : DRIP, available: amt >= MIN_SEND })
    } catch (e) { return res.status(200).json({ usdc: DRIP, available: false, detail: String((e as Error).message || e).slice(0, 100) }) }
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST or GET only' })
  if (/mainnet/i.test(RPC)) return res.status(503).json({ error: 'devnet only' })
  let body: { wallet?: string } | undefined
  try { body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as { wallet?: string } | undefined } catch { body = undefined }
  let to: PublicKey
  try { to = new PublicKey(body?.wallet || '') } catch { return res.status(400).json({ error: 'bad wallet' }) }
  const wallet = to.toBase58()
  const ip = String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || 'unknown').trim()
  try {
    const kp = dripKey()
    const ih = ipHash(ip, kp)
    for (const k of [wallet, ih]) if (Date.now() - (recent.get(k) || 0) < 10 * 60_000) {
      return res.status(429).json({ error: 'Play-money drip already sent. One per wallet per day.' })
    }
    const conn = new Connection(RPC, 'confirmed')
    const [have, stock, drips, sol] = await Promise.all([
      tokenUi(conn, to),
      tokenUi(conn, kp.publicKey),
      dripsToday(conn, kp.publicKey),
      conn.getBalance(kp.publicKey),
    ])
    if (have >= SKIP_IF_HAS) return res.status(200).json({ ok: true, usdc: 0, already: have })
    const now = Math.floor(Date.now() / 1000)
    if (drips.some((d) => d.w === wallet)) return res.status(429).json({ error: 'Play-money drip already sent to this wallet today. One per wallet per day.' })
    if (drips.filter((d) => d.i === ih).length >= MAX_PER_IP) return res.status(429).json({ error: 'Play-money drip already sent to your network enough times today. Try again tomorrow.' })
    const lastHour = drips.filter((d) => now - d.t < HOUR)
    if (lastHour.length >= MAX_PER_HOUR) {
      const wait = Math.max(1, Math.ceil((HOUR - (now - Math.min(...lastHour.map((d) => d.t)))) / 60))
      return res.status(429).json({ error: `Play-money drip is busy. Try again in about ${wait} min.` })
    }
    if (drips.length >= MAX_PER_DAY) return res.status(429).json({ error: 'Play-money drip is used up for today. Try again tomorrow.' })
    const amount = sendable(stock)
    if (amount < MIN_SEND) return res.status(503).json({ error: 'Play-money drip is empty right now.' })
    if (sol < 0.004 * 1e9) return res.status(503).json({ error: 'Play-money drip cannot pay fees right now.' })

    const src = getAssociatedTokenAddressSync(MINT, kp.publicKey)
    const dest = getAssociatedTokenAddressSync(MINT, to)
    const raw = Math.round(amount * 1e6)
    const tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, dest, to, MINT),
      createTransferInstruction(src, dest, kp.publicKey, raw),
      new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(`porps-drip v1 w=${wallet} i=${ih}`, 'utf8') }),
    )
    recent.set(wallet, Date.now()); recent.set(ih, Date.now())
    const signature = await conn.sendTransaction(tx, [kp])
    return res.status(200).json({ ok: true, signature, usdc: amount })
  } catch (e) {
    const m = String((e as Error).message || e)
    if (/not configured/.test(m)) return res.status(503).json({ error: 'Play-money drip is not configured.' })
    return res.status(503).json({ error: 'Play-money drip unavailable right now', detail: m.slice(0, 120) })
  }
}
