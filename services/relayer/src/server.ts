import { Hono } from 'hono'
import { cors } from 'hono/cors'
import {
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getSignatureFromTransaction,
  partiallySignTransaction,
  type Base64EncodedWireTransaction,
  type KeyPairSigner,
  type Signature,
} from '@solana/kit'
import { config, log } from './config'
import type { History } from './history'
import type { Keeper } from './keeper'
import { rememberNonce } from './nonce'
import { RateLimiter } from './rate-limit'
import { rpc } from './rpc'
import { SOLGO_PROGRAM_ADDRESS } from './porps'
import { PolicyError, SPONSORED_KINDS, validateSponsoredTransaction, type Policy } from './validate'

async function waitForConfirmation(sig: Signature, timeoutMs = 45_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const { value } = await rpc.getSignatureStatuses([sig]).send()
    const s = value[0]
    if (s?.err) throw new Error(`transaction failed: ${JSON.stringify(s.err, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}`)
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('confirmation timeout')
}

export function createServer(feePayer: KeyPairSigner, keeper?: Keeper, history?: History) {
  const app = new Hono()
  const limiter = new RateLimiter(config.rateLimitPerMinute, config.rateLimitPerDay)
  const policy: Policy = {
    feePayer: feePayer.address,
    programId: SOLGO_PROGRAM_ADDRESS,
    maxComputeUnitLimit: config.maxComputeUnitLimit,
    maxComputeUnitPriceMicroLamports: config.maxComputeUnitPriceMicroLamports,
    maxInstructions: config.maxInstructions,
  }
  let sponsored = 0

  app.use('*', cors({ origin: config.corsOrigins.includes('*') ? '*' : config.corsOrigins }))

  app.get('/health', async (c) => {
    const { value: balance } = await rpc.getBalance(feePayer.address).send()
    return c.json({
      ok: true,
      feePayer: feePayer.address,
      feePayerLamports: balance.toString(),
      sponsored,
      keeper: keeper
        ? { running: true, recent: keeper.events.slice(-10) }
        : { running: false, ...(process.env.VERCEL ? { note: 'serverless relayer; the settlement keeper runs on a separate worker' } : {}) },
      runtime: process.env.VERCEL ? 'vercel' : 'node',
      historyEntries: history?.size ?? 0,
    })
  })

  app.get('/v1/config', (c) =>
    c.json({
      feePayer: feePayer.address,
      programId: SOLGO_PROGRAM_ADDRESS,
      signingOrder: 'wallet-first',
      maxComputeUnitLimit: config.maxComputeUnitLimit,
      maxComputeUnitPrice: config.maxComputeUnitPriceMicroLamports,
      allow: SPONSORED_KINDS,
    }),
  )

  /** Settled bets (positions are closed on-chain, so this comes from program events). */
  app.get('/v1/history', (c) => {
    const user = c.req.query('user')
    if (!user || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(user)) return c.json({ error: 'user (base58 address) required' }, 400)
    const limit = Math.min(200, Number(c.req.query('limit') ?? 50) || 50)
    return c.json({ user, entries: history ? history.forUser(user as never, limit) : [] })
  })

  /** Ghana-season ranks by net P&L, from the same event index (lets the web build skip RPC scans). */
  app.get('/v1/leaderboard', (c) => {
    const since = Number(c.req.query('since') ?? 0) || 0
    return c.json({ since, rows: history ? history.leaderboard(since) : [] })
  })

  app.post('/v1/sponsor', async (c) => {
    let body: { transaction?: string }
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'expected JSON body { transaction: base64 }' }, 400)
    }
    if (typeof body.transaction !== 'string' || body.transaction.length > 2_000)
      return c.json({ error: 'transaction (base64 wire format) required' }, 400)
    try {
      const wire = new Uint8Array(getBase64Encoder().encode(body.transaction))
      const v = await validateSponsoredTransaction(wire, policy)

      const { value: balance } = await rpc.getBalance(feePayer.address).send()
      if (balance < BigInt(config.minFeePayerLamports)) {
        log('error', 'fee payer low on SOL, refusing to sponsor', { balance })
        return c.json({ error: 'relayer temporarily out of fee budget, send directly' }, 503)
      }
      const limited = limiter.take(v.player)
      if (limited) return c.json({ error: limited }, 429)

      const signed = await partiallySignTransaction([feePayer.keyPair], v.transaction)
      const b64 = getBase64EncodedWireTransaction(signed) as Base64EncodedWireTransaction
      const sim = await rpc
        .simulateTransaction(b64, { encoding: 'base64', sigVerify: true, commitment: 'confirmed' })
        .send()
      if (sim.value.err) {
        log('info', 'sponsor rejected by simulation', { player: v.player, err: sim.value.err, logs: sim.value.logs?.slice(-6) })
        return c.json({ error: 'simulation failed', details: sim.value.err, logs: sim.value.logs?.slice(-10) }, 422)
      }
      const sig = getSignatureFromTransaction(signed)
      await rpc.sendTransaction(b64, { encoding: 'base64', skipPreflight: true, maxRetries: 5n }).send()
      await waitForConfirmation(sig)
      if (v.position && v.nonce !== undefined) rememberNonce(v.position, v.nonce)
      if (history) void history.ingestSignature(rpc, sig).catch(() => undefined)
      sponsored++
      log('info', `sponsored ${v.kind}`, { player: v.player, signature: sig, position: v.position, stake: v.stake })
      return c.json({ signature: sig, kind: v.kind, position: v.position ?? null })
    } catch (e) {
      if (e instanceof PolicyError) return c.json({ error: e.message }, 400)
      log('warn', 'sponsor failed', { error: String(e) })
      return c.json({ error: String(e instanceof Error ? e.message : e) }, 502)
    }
  })

  return app
}
