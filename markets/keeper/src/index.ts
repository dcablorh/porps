import { Keeper, log, short } from './keeper'
import { fileStore, loadKeypair } from './node'
import { HORIZONS, RPC_URL, TICK_MS } from './config'

async function main() {
  const k = new Keeper(loadKeypair(), fileStore())
  const b = await k.balances()
  log(`porps keeper builder=${k.me.toBase58()} rpc=${RPC_URL} horizons=${HORIZONS.map((h) => h.label).join(',')} sol=${b.sol} usdc=${b.usdc} wsol=${b.wsol} (house vault)`)
  // One tick at a time. A tick that overruns keeps running (it cannot be cancelled), so a new tick must not
  // start on top of it: overlapping ticks double-send the same creates. Only a tick stuck for 5 min is abandoned.
  let busySince = 0
  const run = async () => {
    if (busySince && Date.now() - busySince < Number(process.env.TICK_ABANDON_MS || 300_000)) return
    busySince = Date.now()
    const mine = busySince
    try {
      await k.tick()
    } catch (err) { log('tick failed', short(err)) } finally { if (busySince === mine) busySince = 0 }
  }
  await run()
  if (process.argv.includes('--once')) return
  setInterval(run, TICK_MS)
}
main().catch((e) => { console.error(e); process.exit(1) })
