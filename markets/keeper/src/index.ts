import { Keeper, log, short } from './keeper'
import { fileStore, loadKeypair } from './node'
import { HORIZONS, RPC_URL, TICK_MS } from './config'

async function main() {
  const k = new Keeper(loadKeypair(), fileStore())
  const b = await k.balances()
  log(`porps keeper builder=${k.me.toBase58()} rpc=${RPC_URL} horizons=${HORIZONS.map((h) => h.label).join(',')} sol=${b.sol} usdc=${b.usdc} wsol=${b.wsol} (house vault)`)
  let busy = false
  const run = async () => {
    if (busy) return
    busy = true
    try {
      const ms = Number(process.env.TICK_TIMEOUT_MS || 45_000)
      await Promise.race([
        k.tick(),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`tick timed out after ${ms}ms`)), ms)),
      ])
    } catch (err) { log('tick failed', short(err)) } finally { busy = false }
  }
  await run()
  if (process.argv.includes('--once')) return
  setInterval(run, TICK_MS)
}
main().catch((e) => { console.error(e); process.exit(1) })
