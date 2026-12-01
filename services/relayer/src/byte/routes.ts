/**
 * HTTP surface for Byte (https://app.bytearena.fun). Spec: docs/byte/SOLGO-byte-spec.md.
 *
 *   POST /byte/v1/start                 {callsign}            -> {apiKey, runId, watchUrl, state}
 *   GET  /byte/v1/state                 Bearer apiKey         -> state
 *   POST /byte/v1/call                  {direction, stake, seconds}
 *   POST /byte/v1/wait                  {seconds?}            (holds up to BYTE_MAX_WAIT_SECS, then state)
 *   POST /byte/v1/cash-out
 *   GET  /byte/v1/runs/:runId           public spectator JSON (no key; read-only + settles due calls)
 *   GET  /byte/v1/runs/:runId/watch     spectator page (iframe on the Byte stream)
 *   GET  /byte/v1/cover.png             cover image for the Byte game listing
 *   GET  /byte/v1/health
 */
import { Hono, type Context } from 'hono'
import { log } from '../config'
import { rpc } from './rpc'
import { apiKeyFor, newRunId, RUN_ID_RE, runIdFromApiKey, runCreatedAt } from './chain'
import { byteConfig as C, houseSigner } from './config'
import { COVER_PNG_BASE64 } from './cover'
import { cashOut, GameError, oraclePrints, referenceCandles, placeCall, refresh, render, startRun, waitTurn, warmReference } from './game'
import { WATCH_HTML } from './watch'

const json = (c: Context, body: unknown, status = 200) =>
  c.body(JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)), status as never, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
  })

function auth(c: Context): string {
  const h = c.req.header('authorization') ?? ''
  const key = h.replace(/^Bearer\s+/i, '').trim()
  const runId = key ? runIdFromApiKey(key) : null
  if (!runId) throw new GameError('missing or invalid apiKey: send "Authorization: Bearer <apiKey>" from POST /byte/v1/start', 401)
  return runId
}

async function stateBody(runId: string, extra: { lastAction?: string; error?: string } = {}, startedAtMs = Date.now()) {
  const [s] = await Promise.all([refresh(runId, startedAtMs), warmReference()])
  return render(s, extra)
}

/** Rule rejections come back as 200 with `error` + the full state, so the agent can recover in one step. */
async function act(c: Context, runId: string, label: string, fn: () => Promise<unknown>) {
  const t0 = Date.now()
  try {
    await fn()
    return json(c, { accepted: true, ...(await stateBody(runId, { lastAction: label }, t0)) })
  } catch (e) {
    if (e instanceof GameError && e.status < 500 && e.status !== 401 && e.status !== 404 && e.status !== 429) {
      return json(c, { accepted: false, ...(await stateBody(runId, { lastAction: label, error: e.message }, t0)) })
    }
    throw e
  }
}

export function createByteRoutes(): Hono {
  const app = new Hono()

  app.onError((e, c) => {
    if (e instanceof GameError) return json(c, { error: e.message }, e.status)
    log('error', 'byte route failed', { path: c.req.path, error: String(e).slice(0, 400) })
    return json(c, { error: `server error: ${String((e as Error).message ?? e).slice(0, 200)}. Read the state again in a few seconds.` }, 500)
  })

  app.options('*', (c) =>
    c.body(null, 204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    }),
  )

  app.get('/byte/v1/health', async (c) => {
    const house = await houseSigner()
    const bal = (await rpc.getBalance(house.address, { commitment: 'confirmed' }).send()).value
    return json(c, { ok: C.enabled, house: house.address, houseSol: Number(bal) / 1e9, maxRounds: C.maxRounds, startPlay: C.startPlay })
  })

  app.post('/byte/v1/start', async (c) => {
    if (!C.enabled) throw new GameError('SOLGO Byte runs are paused', 503)
    const body = (await c.req.json().catch(() => ({}))) as { callsign?: string }
    const ip = (c.req.header('x-forwarded-for') ?? c.req.header('x-real-ip') ?? 'local').split(',')[0].trim()
    const runId = newRunId()
    await startRun(runId, String(body.callsign ?? 'byte'), ip)
    const apiKey = apiKeyFor(runId)
    const state = await stateBody(runId, { lastAction: 'start' })
    return json(c, { ...state, apiKey, watchUrl: `${C.publicUrl}/byte/v1/runs/${runId}/watch` })
  })

  app.get('/byte/v1/state', async (c) => json(c, await stateBody(auth(c))))

  app.post('/byte/v1/call', async (c) => {
    const runId = auth(c)
    const b = (await c.req.json().catch(() => ({}))) as { direction?: string; stake?: unknown; seconds?: unknown }
    const dir = b.direction === 'down' ? 'down' : b.direction === 'up' ? 'up' : null
    return act(c, runId, `call_${b.direction}(stake=${b.stake}, seconds=${b.seconds ?? 30})`, async () => {
      if (!dir) throw new GameError('direction must be "up" or "down"')
      await placeCall(runId, dir, b.stake, b.seconds)
    })
  })

  app.post('/byte/v1/wait', async (c) => {
    const runId = auth(c)
    const b = (await c.req.json().catch(() => ({}))) as { seconds?: unknown }
    const t0 = Date.now()
    return act(c, runId, 'wait', () => waitTurn(runId, b.seconds, t0))
  })

  app.post('/byte/v1/cash-out', async (c) => {
    const runId = auth(c)
    return act(c, runId, 'cash_out', () => cashOut(runId))
  })

  // Spectator JSON, deduped per run for ~1.2 s so many viewers cost one chain read.
  const publicCache = new Map<string, { at: number; body: Promise<unknown> }>()
  app.get('/byte/v1/runs/:runId', async (c) => {
    const runId = c.req.param('runId')
    if (!RUN_ID_RE.test(runId)) throw new GameError('unknown run', 404)
    let hit = publicCache.get(runId)
    if (!hit || Date.now() - hit.at > 1_200) {
      hit = { at: Date.now(), body: stateBody(runId).then((state) => ({ ...state, oracleHistory: oraclePrints(runCreatedAt(runId) - 300), referenceCandles: referenceCandles() })) }
      hit.body.catch(() => publicCache.delete(runId))
      publicCache.set(runId, hit)
      if (publicCache.size > 200) publicCache.delete(publicCache.keys().next().value as string)
    }
    return json(c, await hit.body)
  })

  app.get('/byte/v1/runs/:runId/watch', (c) =>
    c.body(WATCH_HTML, 200, {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': 'frame-ancestors *',
      'cache-control': 'no-store',
    }),
  )

  app.get('/byte/v1/cover.png', (c) =>
    c.body(Buffer.from(COVER_PNG_BASE64, 'base64'), 200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600' }),
  )

  return app
}
