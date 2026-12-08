/**
 * Porps one-time signup grant (devnet only): every new wallet gets GRANT_USDC real Circle devnet USDC
 * (default 10) exactly ONCE IN ITS LIFETIME. After that the player tops up from faucet.circle.com.
 *
 * Once-only is enforced ON CHAIN, not in a database: the grant transaction also creates a tiny marker
 * account derived from the grant wallet with seed = sha256(recipient)[0..32] (SystemProgram createAccountWithSeed).
 * A second grant for the same wallet tries to create the same account and the whole transaction fails, so even two
 * simultaneous requests cannot both pay. Abuse guards on top (memo "porps-grant v1 w=<wallet> i=<ip hash>"):
 * at most GRANT_MAX_PER_IP per IP per 24 h, GRANT_MAX_PER_HOUR and GRANT_MAX_PER_DAY across everyone.
 * The caps are generous so judges and new users are not turned away; the stock check below is the real limit,
 * and the per-IP cap is loose because many phone users share one carrier-grade NAT address.
 * The grant key comes from PORPS_DRIP_KEY (the existing drip wallet 4wKZ…, base58 or JSON array), never in the repo.
 */
import { createHash } from 'crypto'
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js'
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token'
import bs58 from 'bs58'

const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com'
const USDC = new PublicKey(process.env.PORPS_USDC_MINT || '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')
const GRANT = Number(process.env.GRANT_USDC || 10)
const MAX_PER_HOUR = Number(process.env.GRANT_MAX_PER_HOUR || 150)
const MAX_PER_DAY = Number(process.env.GRANT_MAX_PER_DAY || 1000)
const MAX_PER_IP = Number(process.env.GRANT_MAX_PER_IP || 40)
const DAY = 86_400, HOUR = 3_600
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
const TAG = /porps-grant v1 w=(\w+) i=(\w+)/
const recent = new Map<string, number>()

function grantKey(): Keypair {
  const raw = (process.env.PORPS_DRIP_KEY || '').trim()
  if (!raw) throw new Error('not configured')
  return Keypair.fromSecretKey(raw.startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw))
}
const ipHash = (ip: string, kp: Keypair) => createHash('sha256').update(Buffer.from(kp.secretKey.slice(0, 32))).update('|' + ip).digest('hex').slice(0, 16)
const seedFor = (wallet: string) => createHash('sha256').update('porps-grant|' + wallet).digest('hex').slice(0, 32)
export const markerFor = (base: PublicKey, wallet: string) => PublicKey.createWithSeed(base, seedFor(wallet), SystemProgram.programId)

async function tokenUi(conn: Connection, owner: PublicKey) {
  const ata = getAssociatedTokenAddressSync(USDC, owner)
  let err: unknown
  for (let i = 0; i < 3; i++) {
    try { return Number((await conn.getTokenAccountBalance(ata)).value.uiAmount ?? 0) } catch (e) {
      if (/could not find account|invalid param/i.test(String((e as Error)?.message || e))) return 0
      err = e; await new Promise((r) => setTimeout(r, 300 * 2 ** i))
    }
  }
  throw err
}

async function grantsToday(conn: Connection, who: PublicKey) {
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

type Req = { method?: string; body?: unknown; query?: Record<string, string | string[] | undefined>; headers: Record<string, string | string[] | undefined> }
type Res = { setHeader(k: string, v: string): void; status(n: number): { json(b: unknown): void } }

export default async function handler(req: Req, res: Res) {
  res.setHeader('cache-control', 'no-store')
  if (/mainnet/i.test(RPC)) return res.status(503).json({ error: 'devnet only' })
  const conn = new Connection(RPC, 'confirmed')
  if (req.method === 'GET') {
    // Public, read-only: the grant amount, whether the grant wallet can pay it, and (with ?wallet=) whether that wallet already had it.
    try {
      const kp = grantKey()
      const stock = await tokenUi(conn, kp.publicKey)
      const w = typeof req.query?.wallet === 'string' ? req.query.wallet : ''
      let used: boolean | undefined
      if (w) { try { new PublicKey(w); used = !!(await conn.getAccountInfo(await markerFor(kp.publicKey, w))) } catch { /* bad address */ } }
      return res.status(200).json({ usdc: GRANT, available: stock >= GRANT, signupsCovered: Math.floor(stock / GRANT), used })
    } catch (e) { return res.status(200).json({ usdc: GRANT, available: false, detail: String((e as Error).message || e).slice(0, 100) }) }
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST or GET only' })
  let wallet = ''
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body as { wallet?: string }) || {}
    wallet = String(b.wallet || '')
    new PublicKey(wallet)
  } catch { return res.status(400).json({ error: 'wallet address required' }) }
  const to = new PublicKey(wallet)
  const ip = String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || 'unknown').trim()
  try {
    const kp = grantKey()
    const ih = ipHash(ip, kp)
    const marker = await markerFor(kp.publicKey, wallet)
    if (await conn.getAccountInfo(marker)) return res.status(409).json({ used: true, error: 'This wallet already received its one-time USDC grant. Get more from faucet.circle.com.' })
    if (Date.now() - (recent.get(wallet) || 0) < 5 * 60_000) return res.status(429).json({ error: 'Your grant is on its way. Give it a minute.' })
    const [stock, grants, sol] = await Promise.all([tokenUi(conn, kp.publicKey), grantsToday(conn, kp.publicKey), conn.getBalance(kp.publicKey)])
    const now = Math.floor(Date.now() / 1000)
    if (grants.filter((d) => d.i === ih).length >= MAX_PER_IP) return res.status(429).json({ error: 'Your network already received enough signup grants today. Try again tomorrow, or use faucet.circle.com.' })
    const lastHour = grants.filter((d) => now - d.t < HOUR)
    if (lastHour.length >= MAX_PER_HOUR) return res.status(429).json({ error: 'Signup grants are busy. Try again in a few minutes.' })
    if (grants.length >= MAX_PER_DAY) return res.status(429).json({ error: 'Signup grants are used up for today. Try again tomorrow, or use faucet.circle.com.' })
    if (stock < GRANT) return res.status(503).json({ error: `The signup grant wallet is out of USDC right now (it pays ${GRANT} USDC per new wallet). Get USDC from faucet.circle.com meanwhile.` })
    if (sol < 0.006 * 1e9) return res.status(503).json({ error: 'The signup grant cannot pay fees right now.' })

    const rent = await conn.getMinimumBalanceForRentExemption(0)
    const src = getAssociatedTokenAddressSync(USDC, kp.publicKey)
    const dest = getAssociatedTokenAddressSync(USDC, to)
    const tx = new Transaction().add(
      // the once-in-a-lifetime marker: fails the whole tx if this wallet was granted before
      SystemProgram.createAccountWithSeed({ fromPubkey: kp.publicKey, basePubkey: kp.publicKey, seed: seedFor(wallet), newAccountPubkey: marker, lamports: rent, space: 0, programId: SystemProgram.programId }),
      createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, dest, to, USDC),
      createTransferInstruction(src, dest, kp.publicKey, BigInt(Math.round(GRANT * 1e6))),
      new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(`porps-grant v1 w=${wallet} i=${ih}`, 'utf8') }),
    )
    recent.set(wallet, Date.now())
    const signature = await conn.sendTransaction(tx, [kp])
    return res.status(200).json({ ok: true, signature, usdc: GRANT })
  } catch (e) {
    const m = String((e as Error).message || e)
    if (/not configured/.test(m)) return res.status(503).json({ error: 'The signup grant is not configured.' })
    if (/already in use/i.test(m)) return res.status(409).json({ used: true, error: 'This wallet already received its one-time USDC grant. Get more from faucet.circle.com.' })
    return res.status(503).json({ error: 'The signup grant is unavailable right now', detail: m.slice(0, 120) })
  }
}
