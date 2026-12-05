/**
 * Devnet e2e: initialize (once) -> allowlist SOL/BTC/ETH/BNB/XRP -> create a ~330 s SOL market (and BTC if
 * E2E_BTC != 0 and funds allow) -> wait -> resolve -> LAST: update_config(new_admin = keeper wallet).
 * Every signature goes to stdout and e2e-runs/<ts>.json.
 */
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js'
import { readFileSync, mkdirSync, writeFileSync } from 'fs'
import path from 'path'
import { createMarket, fetchConfig, initialize, resolveMarket, fetchPorpsMarket, seedFeeds, listFeeds, updateConfig } from '../client'

const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com'
if (/mainnet/i.test(RPC)) throw new Error('devnet only')
const KP = process.env.DEPLOYER || `${process.env.HOME}/.config/solana/porps-devnet.json`
const NEW_ADMIN = new PublicKey(process.env.NEW_ADMIN || 'AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre') // keeper wallet
const DURATION = Number(process.env.E2E_SECS || 330)
const ex = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const dir = path.join(__dirname, '..', 'e2e-runs')
const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
const out: Record<string, any> = { rpc: RPC, programId: process.env.PORPS_RESOLVER_PROGRAM_ID || '7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s', markets: [] }
const save = () => { mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify(out, null, 2)) }
const log = (k: string, sig: string, extra = '') => { console.log(`${k} ${sig} ${ex(sig)} ${extra}`) }

async function settle(conn: Connection, admin: Keypair, rec: any) {
  const pm = new PublicKey(rec.pmMarket)
  const m = await fetchPorpsMarket(conn, pm)
  const wait = Math.max(0, (m!.endTs - Math.floor(Date.now() / 1000) + 5) * 1000)
  console.log(`[${rec.asset}] waiting ${Math.round(wait / 1000)}s for expiry...`)
  await sleep(wait)
  for (let i = 0; ; i++) {
    try {
      const r = await resolveMarket(conn, admin, pm)
      log(`resolve[${rec.asset}]`, r.signature, `${r.priceSource} outcome=${r.audit.outcome} settle=${r.audit.price}e${r.audit.expo} pt=${r.audit.publishTime}`)
      Object.assign(rec, { resolve: r.signature, postSignatures: r.postSignatures, priceSource: r.priceSource, outcome: r.audit.outcome, settlePrice: r.audit.price.toString(), settleExpo: r.audit.expo, publishTime: r.audit.publishTime, auditFeedId: r.audit.feedId })
      save()
      return
    } catch (e: any) {
      if (i > 24 || !/WaitForPrint|NotExpired/.test(String(e?.message))) throw e
      console.log(`[${rec.asset}] retry: ${e.message}`); await sleep(10_000)
    }
  }
}

;(async () => {
  const conn = new Connection(RPC, 'confirmed')
  const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(KP, 'utf8'))))
  out.admin = admin.publicKey.toBase58()
  out.startBalanceSol = (await conn.getBalance(admin.publicKey)) / LAMPORTS_PER_SOL
  if (!(await fetchConfig(conn))) {
    out.initialize = await initialize(conn, admin); log('initialize', out.initialize); save()
  }
  out.addFeeds = await seedFeeds(conn, admin); log('add_feed x5', out.addFeeds)
  out.feeds = (await listFeeds(conn)).map((f) => ({ symbol: f.symbol, feedId: f.feedId, pda: f.pda.toBase58(), maxConfBps: f.maxConfBps }))
  console.log('feeds', out.feeds.map((f: any) => f.symbol).join(', ')); save()

  const assets: ('SOL' | 'BTC')[] = ['SOL']
  if (process.env.E2E_BTC !== '0' && (await conn.getBalance(admin.publicKey)) > 0.2 * LAMPORTS_PER_SOL) assets.push('BTC')
  for (const asset of assets) {
    try {
      const c = await createMarket(conn, admin, { asset, horizonSecs: DURATION })
      log(`create[${asset}]`, c.signature, `market=${c.pmMarket.toBase58()} strike=${c.strikePrice}e${c.strikeExpo} end=${c.endTs}`)
      out.markets.push({ asset, pmMarket: c.pmMarket.toBase58(), marketId: c.marketId.toString(), feedId: c.feedId, endTs: c.endTs, create: c.signature, strike: c.strikePrice.toString(), strikeExpo: c.strikeExpo })
      save()
    } catch (e: any) {
      if (asset === 'SOL') throw e
      console.log(`[${asset}] create skipped: ${e.message}`); out[`${asset}_create_error`] = String(e.message)
    }
  }
  const results = await Promise.allSettled(out.markets.map((rec: any) => settle(conn, admin, rec)))
  results.forEach((r, i) => { if (r.status === 'rejected') out.markets[i].resolveError = String((r.reason as Error)?.message ?? r.reason) })
  save()
  const sol = out.markets.find((m: any) => m.asset === 'SOL')
  if (!sol?.resolve) throw new Error('SOL market did not resolve; NOT handing admin to keeper')

  // LAST: hand admin to the keeper wallet, only after the e2e succeeded.
  out.updateConfig = await updateConfig(conn, admin, NEW_ADMIN)
  const cfg = await fetchConfig(conn)
  out.newAdmin = cfg!.admin.toBase58()
  log('update_config(new_admin)', out.updateConfig, `admin=${out.newAdmin}`)
  if (out.newAdmin !== NEW_ADMIN.toBase58()) throw new Error('admin hand-off did not take effect')
  out.endBalanceSol = (await conn.getBalance(admin.publicKey)) / LAMPORTS_PER_SOL
  save()
  console.log('E2E_JSON', file)
  console.log(JSON.stringify(out, null, 2))
})().catch((e) => { out.error = String(e?.message ?? e); save(); console.error(e); process.exit(1) })
