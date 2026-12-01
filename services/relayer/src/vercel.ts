/**
 * Vercel entry (serverless, Node runtime). Same HTTP surface as the box relayer
 * (/health, /v1/config, /v1/history, /v1/leaderboard, POST /v1/sponsor) but:
 *  - the fee payer comes from FEE_PAYER_SECRET_KEY (Vercel Sensitive env var);
 *  - there is no keeper and no websocket (RUN_KEEPER is ignored here; the keeper runs on the box);
 *  - history/leaderboard are rebuilt from the program's on-chain events on demand, cached per warm instance
 *    for HISTORY_TTL_SECS (default 10s). Nothing is persisted.
 *  - /byte/v1/* is the Byte arena game API (src/byte), configured by BYTE_* env vars.
 */
import { Hono } from 'hono'
import { handle } from 'hono/vercel'
import { config, loadSignerFromEnv, log } from './config'
import { History } from './history'
import { rpc } from './rpc'
import { createServer } from './server'
import { createByteRoutes } from './byte/routes'

const TTL_MS = Number(process.env.HISTORY_TTL_SECS ?? 10) * 1000
const history = new History()
let refreshedAt = 0
let inflight: Promise<void> | null = null

function refresh(): Promise<void> {
  if (Date.now() - refreshedAt < TTL_MS) return Promise.resolve()
  inflight ??= history
    .backfill(rpc, refreshedAt === 0 ? 300 : 60, 25_000)
    .then(() => {
      refreshedAt = Date.now()
    })
    .catch((e) => log('warn', 'history refresh failed', { error: String(e) }))
    .finally(() => {
      inflight = null
    })
  return inflight
}

let app: Hono | undefined
async function getApp() {
  if (app) return app
  const feePayer = await loadSignerFromEnv()
  if (!feePayer) throw new Error('FEE_PAYER_SECRET_KEY is not set')
  const inner = createServer(feePayer, undefined, history)
  const outer = new Hono()
  outer.use('*', async (c, next) => {
    const p = new URL(c.req.url).pathname
    if (p.startsWith('/v1/history') || p.startsWith('/v1/leaderboard')) await refresh()
    else if (p === '/health') void refresh() // never block the health check on chain reads
    await next()
  })
  // SOLGO x Byte game API (docs/byte/SOLGO-byte-spec.md). Mounted first so its paths never hit the relayer.
  outer.route('/', createByteRoutes())
  outer.route('/', inner)
  app = outer
  return outer
}

const handler = async (req: Request) => handle(await getApp())(req)
export const GET = handler
export const POST = handler
export const OPTIONS = handler
