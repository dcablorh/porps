/** Devnet e2e: initialize (once), create a ~330 s market, wait for expiry, resolve, print signatures. */
import { Connection, Keypair } from '@solana/web3.js'
import { readFileSync, mkdirSync, writeFileSync } from 'fs'
import path from 'path'
import { createMarket, fetchConfig, initialize, resolveMarket, fetchPorpsMarket } from '../client'

const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com'
if (/mainnet/i.test(RPC)) throw new Error('devnet only')
const KP = process.env.DEPLOYER || `${process.env.HOME}/.config/solana/porps-devnet.json`
const DURATION = Number(process.env.E2E_SECS || 330)
const ex = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  const conn = new Connection(RPC, 'confirmed')
  const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(KP, 'utf8'))))
  const out: Record<string, unknown> = { admin: admin.publicKey.toBase58() }
  if (!(await fetchConfig(conn))) {
    const s = await initialize(conn, admin)
    console.log('initialize', ex(s)); out.initialize = s
  }
  const c = await createMarket(conn, admin, { horizonSecs: DURATION })
  console.log('create', c.pmMarket.toBase58(), 'end', c.endTs, 'strike', c.strikePrice.toString(), 'e', c.strikeExpo, ex(c.signature))
  Object.assign(out, { pmMarket: c.pmMarket.toBase58(), marketId: c.marketId.toString(), endTs: c.endTs, create: c.signature, strike: c.strikePrice.toString(), expo: c.strikeExpo })
  const m = await fetchPorpsMarket(conn, c.pmMarket)
  const wait = (m!.endTs - Math.floor(Date.now() / 1000) + 5) * 1000
  console.log(`waiting ${Math.round(wait / 1000)}s for expiry...`)
  await sleep(wait)
  for (let i = 0; ; i++) {
    try {
      const r = await resolveMarket(conn, admin, c.pmMarket)
      console.log('resolve', r.priceSource, ex(r.signature), r.postSignatures.map(ex))
      console.log('audit', { ...r.audit, pmMarket: r.audit.pmMarket.toBase58(), priceUpdate: r.audit.priceUpdate.toBase58(), resolver: r.audit.resolver.toBase58() })
      Object.assign(out, { resolve: r.signature, postSignatures: r.postSignatures, priceSource: r.priceSource, outcome: r.audit.outcome, settlePrice: r.audit.price.toString(), publishTime: r.audit.publishTime })
      break
    } catch (e: any) {
      if (i > 20 || !/WaitForPrint|NotExpired/.test(String(e?.message))) throw e
      console.log('retry:', e.message); await sleep(10_000)
    }
  }
  const dir = path.join(__dirname, '..', 'e2e-runs')
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, `${Date.now()}.json`), JSON.stringify(out, null, 2))
  console.log(JSON.stringify(out, null, 2))
})().catch((e) => { console.error(e); process.exit(1) })
