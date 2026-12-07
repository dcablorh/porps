/**
 * Devnet smoke test: a separate tester wallet (like a player's burner) gets mUSDC from the
 * pm-AMM faucet, buys UP (YES) or DOWN (NO) on the newest open Porps market, and prints the tx.
 *   npx tsx scripts/test-trade.ts [up|down] [mUSDC]
 */
import fs from 'fs'
import { Connection, Keypair, LAMPORTS_PER_SOL } from '@solana/web3.js'
import { AnchorProvider, Wallet } from '@anchor-lang/core'
import { PmAmmClient, type MarketAccount } from '@pm-amm/sdk'
import { MUSDC_MINT, PM_AMM_PROGRAM_ID, RPC_URL } from '../src/config'
const FAUCET_URL = 'https://pm-amm-devnet.vercel.app/api/faucet' // legacy mUSDC script
import { Keeper, nameOf, parseName } from '../src/keeper'
import { loadKeypair } from '../src/node'
import { minOutput, quoteSwap } from '../src/pm-amm-helpers'

const TESTER = process.env.TESTER_KEYPAIR || '/home/box/porps-keys/tester.json'

async function main() {
  const side = (process.argv[2] || 'up') as 'up' | 'down'
  const amount = Number(process.argv[3] || 10)
  if (!fs.existsSync(TESTER)) fs.writeFileSync(TESTER, JSON.stringify(Array.from(Keypair.generate().secretKey)), { mode: 0o600 })
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(TESTER, 'utf8'))))
  const conn = new Connection(RPC_URL, 'confirmed')
  console.log('tester', kp.publicKey.toBase58(), (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL, 'SOL')
  const f = await fetch(FAUCET_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet: kp.publicKey.toBase58(), role: 'player' }) })
  const fb = await f.json().catch(() => null)
  console.log('faucet', f.status, JSON.stringify(fb))
  if (fb?.signature) await conn.confirmTransaction(fb.signature, 'confirmed')

  const keeper = new Keeper(loadKeypair())
  const t = Math.floor(Date.now() / 1000)
  const open = (await keeper.ownMarkets()).filter(({ m }) => parseName(nameOf(m)) && !m.resolved && m.endTs.toNumber() > t + 30)
  open.sort((a, b) => a.m.endTs.toNumber() - b.m.endTs.toNumber())
  const target = open[0]
  if (!target) throw new Error('no open Porps market')
  const client = PmAmmClient.fromProvider(new AnchorProvider(conn, new Wallet(kp), { commitment: 'confirmed' }), PM_AMM_PROGRAM_ID, MUSDC_MINT)
  const m = (await client.fetchMarket(target.pda)) as MarketAccount
  const dir = side === 'up' ? 'usdcToYes' : 'usdcToNo'
  const q = quoteSwap(m, dir, amount * 1_000_000)
  const sig = await client.send.swap(target.pda, dir, amount * 1_000_000, minOutput(q))
  console.log(`bought ${side.toUpperCase()} on "${nameOf(m)}" ${target.pda.toBase58()} for ${amount} mUSDC -> ~${(q.out / 1e6).toFixed(3)} shares; sig=${sig}`)
}
main().catch((e) => { console.error(e); process.exit(1) })
