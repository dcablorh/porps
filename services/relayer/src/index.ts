import { serve } from '@hono/node-server'
import { config, loadSigner, log } from './config'
import { History } from './history'
import { Keeper } from './keeper'
import { rpc, rpcSubscriptions } from './rpc'
import { createServer } from './server'
import { SOLGO_PROGRAM_ADDRESS } from './solgo'

async function main() {
  const feePayer = await loadSigner(config.feePayerKeypairPath)
  const keeperSigner = config.keeperKeypairPath ? await loadSigner(config.keeperKeypairPath) : feePayer
  const { value: bal } = await rpc.getBalance(feePayer.address).send()
  log('info', 'solgo relayer booting', {
    rpc: config.rpcUrl,
    program: SOLGO_PROGRAM_ADDRESS,
    feePayer: feePayer.address,
    feePayerSol: Number(bal) / 1e9,
    relayer: config.runRelayer,
    keeper: config.runKeeper,
  })
  const history = new History(config.historyFile)
  void history.backfill(rpc).catch((e) => log('warn', 'history backfill failed', { error: String(e) }))
  void history.subscribe(rpcSubscriptions)
  process.on('SIGTERM', () => {
    history.flush()
    process.exit(0)
  })
  let keeper: Keeper | undefined
  if (config.runKeeper) {
    keeper = new Keeper(keeperSigner, history)
    keeper.start()
  }
  if (config.runRelayer) {
    const app = createServer(feePayer, keeper, history)
    serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) =>
      log('info', `relayer listening on http://${config.host}:${info.port}`),
    )
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
