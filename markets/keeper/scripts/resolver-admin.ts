/**
 * One-off devnet admin for porps_resolver: initialize (admin = the keeper wallet), tune limits, allowlist feeds.
 *   BUILDER_KEYPAIR=/path/builder.json npx tsx scripts/resolver-admin.ts [SOL,BTC,ETH]
 * Idempotent: skips initialize if the config exists; update_config only when limits differ. No keys are read from the repo.
 */
import { Connection, Transaction, sendAndConfirmTransaction } from '@solana/web3.js'
import * as L from '../../resolver/client/layout'
import { loadKeypair } from '../src/node'
import { RPC_URL } from '../src/config'

const WANT = { maxOpenAgeSecs: 120, maxSettleDelaySecs: 600, minDurationSecs: 300 }
async function main() {
  const admin = loadKeypair()
  const conn = new Connection(RPC_URL, 'confirmed')
  const symbols = (process.argv[2] || 'SOL,BTC').split(',')
  const send = async (label: string, ...ixs: Parameters<Transaction['add']>) => {
    const sig = await sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [admin])
    console.log(label, sig)
  }
  if (!(await conn.getAccountInfo(L.configPda()))) await send('initialize', L.initializeIx(admin.publicKey, WANT))
  const cfg = L.decodeConfig((await conn.getAccountInfo(L.configPda()))!.data)
  if (!cfg.admin.equals(admin.publicKey)) throw new Error(`config admin is ${cfg.admin.toBase58()}, not ${admin.publicKey.toBase58()}`)
  if (cfg.maxOpenAgeSecs !== WANT.maxOpenAgeSecs || cfg.maxSettleDelaySecs !== WANT.maxSettleDelaySecs || cfg.minDurationSecs !== WANT.minDurationSecs) await send('update_config', L.updateConfigIx(admin.publicKey, WANT))
  for (const s of symbols) {
    const f = L.FEEDS[s as keyof typeof L.FEEDS]
    if (!f) throw new Error(`unknown feed ${s}`)
    if (!(await conn.getAccountInfo(L.feedPda(f.feedId)))) await send(`add_feed ${s}`, L.addFeedIx(admin.publicKey, f))
    else console.log(`feed ${s} already allowlisted`)
  }
  console.log(JSON.stringify(L.decodeConfig((await conn.getAccountInfo(L.configPda()))!.data), (_, v) => (typeof v === 'bigint' ? v.toString() : v && v.toBase58 ? v.toBase58() : v), 2))
}
main().catch((e) => { console.error(e); process.exit(1) })
