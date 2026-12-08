/**
 * Serverless keeper tick. Opens the current window's markets, settles expired ones from Pyth and
 * claims back liquidity, exactly like the box keeper (same code, api/_keeper). The web app pings it
 * while anyone has Porps open, and a Vercel cron pings it too, so markets keep rolling without the box.
 * Market ids are deterministic per window, so two keepers running at once cannot open a window twice.
 * The builder key comes from the PORPS_BUILDER_KEY env var (sensitive) and never leaves the server.
 */
import { Keypair } from '@solana/web3.js'
import bs58 from 'bs58'
import { Keeper, short } from './_keeper/keeper.js'

let keeper: Keeper | null = null
let last: { at: number; ok: boolean; note?: string } = { at: 0, ok: true }
let running: Promise<void> | null = null
const MIN_GAP_MS = 20_000
/** The function is killed at 60 s; keep the tick's own budget and the response well inside that. */
const TICK_BUDGET_MS = Number(process.env.KEEPER_TICK_BUDGET_MS || 32_000)
const RESPONSE_BUDGET_MS = 36_000
const RPC_TRANSIENT = /rpc \d{3}|rate.?limit|too many requests|fetch failed|429|timed? ?out/i

function builder(): Keypair {
  const raw = (process.env.PORPS_BUILDER_KEY || '').trim()
  if (!raw) throw new Error('PORPS_BUILDER_KEY is not set')
  return Keypair.fromSecretKey(raw.startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw))
}

export default async function handler(_req: unknown, res: { setHeader(k: string, v: string): void; status(n: number): { json(b: unknown): void } }) {
  res.setHeader('cache-control', 'no-store')
  try {
    if (Date.now() - last.at > MIN_GAP_MS && !running) {
      keeper ||= new Keeper(builder())
      keeper.tickDeadline = Date.now() + TICK_BUDGET_MS
      last = { at: Date.now(), ok: true }
      running = keeper.tick().catch((e) => { last = { at: Date.now(), ok: false, note: short(e).slice(0, 160) } }).finally(() => { running = null })
    }
    // Answer within RESPONSE_BUDGET_MS even if the tick is still going: the tick stops starting new work at its
    // deadline (KEEPER_TICK_BUDGET_MS) and the next ping continues. Before, the response waited for the whole tick and
    // Vercel cut the function off at 60 s (504) when public devnet rate-limited it.
    let pending = false
    if (running) {
      const r = running
      pending = await Promise.race([r.then(() => false), new Promise<boolean>((ok) => setTimeout(() => ok(true), RESPONSE_BUDGET_MS))])
    }
    // Devnet RPCs sometimes rate-limit every endpoint for a few seconds. That is transient: the next ping (cron every
    // few minutes, or the web app) retries, so answer 200 ok:true with degraded:true instead of reporting a failure.
    const transient = !pending && !last.ok && RPC_TRANSIENT.test(last.note || '')
    res.status(200).json({
      ok: pending || transient ? true : last.ok,
      pending,
      ...(transient ? { degraded: true } : {}),
      ranAt: Math.floor(last.at / 1000),
      note: pending ? 'tick still running, continues in the background of this invocation' : last.note,
    })
  } catch (e) {
    res.status(503).json({ ok: false, error: short(e).slice(0, 160) })
  }
}
