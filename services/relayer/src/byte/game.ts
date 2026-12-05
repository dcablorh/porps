/**
 * PORPS x Byte: the game engine. Stateless by design (Vercel functions): everything is derived from devnet.
 *
 *  run wallet   = key derived from HMAC(BYTE_RUN_SECRET, runId); funded by the house at start with a memo.
 *  round n      = PORPS position PDA [position, runWallet, n]. Exists -> call is live. Gone but has signatures
 *                 -> settled (outcome read from the settle tx's PositionSettled event).
 *  settlement   = permissionless settle_position, sent by this API (house pays the fee) on any state read
 *                 once a Pyth price published at/after expiry is on-chain. The box keeper may also do it.
 *  finish       = all rounds played, bankroll below the smallest stake, cash out, or time limit.
 *                 Then the run wallet is swept back to the house.
 */
import {
  getBase58Encoder,
  getBase64Encoder,
  type Address,
  type Signature,
} from '@solana/kit'
import { log } from '../config'
import { rpc } from './rpc'
import {
  findPositionPda,
  getOpenPositionInstructionAsync,
  getOpenPositionInstructionDataDecoder,
  getPositionDecoder,
  getSettlePositionInstructionAsync,
  OPEN_POSITION_DISCRIMINATOR,
  parsePositionSettledEvent,
  POSITION_REFUNDED_EVENT_DISCRIMINATOR,
  POSITION_SETTLED_EVENT_DISCRIMINATOR,
  SOLGO_PROGRAM_ADDRESS,
  type Position,
} from '../porps'
import { byteConfig as C, houseSigner, LAMPORTS_PER_PLAY } from './config'
import { ChainError, explorerAddress, explorerTx, memoIx, runCreatedAt, runSigner, sendAndConfirm, transferIx } from './chain'
import { oraclePrints, readOracle, readReference, SOL_USD_PUSH_FEED, type OracleRead } from './market'

const UPDOWN_MULTIPLIER = 19_000n // 1.90x (on-chain cap for UP/DOWN)
const FEE_BPS = 200n // program fee on winnings
const WIN_RETURN = Number((UPDOWN_MULTIPLIER * (10_000n - FEE_BPS)) / 10_000n) / 10_000 // 1.862
const ORACLE_CADENCE_SECS = 30

export class GameError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

const play = (lamports: bigint) => Number(lamports) / Number(LAMPORTS_PER_PLAY)
const usdOf = (raw: bigint, exponent: number) => Number(raw) * 10 ** exponent
const round4 = (x: number) => Math.round(x * 10_000) / 10_000
const now = () => Math.floor(Date.now() / 1000)

// ── immutable per-run facts, cached per warm instance ─────────────────────────
interface Meta {
  callsign: string
  fundSig: string
  startedAt: number
}
interface Settled {
  round: number
  direction: 'up' | 'down'
  stakePlay: number
  seconds: number
  strikeUsd: number
  won: boolean
  refunded: boolean
  payoutPlay: number
  profitPlay: number
  settleUsd: number | null
  openTx: string
  settleTx: string
  settledAt: number | null
}
const metaCache = new Map<string, Meta>()
const settledCache = new Map<string, Settled>() // key `${runId}:${n}`
const settlePrices = new Map<string, number>() // position -> oracle usd we settled against
const settling = new Set<string>()
const unusedSeen = new Map<string, number>() // `${runId}:${n}` -> when we last saw that round unused

async function positionPda(user: Address, n: number) {
  return (await findPositionPda({ user, nonce: BigInt(n) }))[0]
}

async function readMeta(runId: string, wallet: Address): Promise<Meta | null> {
  const hit = metaCache.get(runId)
  if (hit) return hit
  const sigs = await rpc.getSignaturesForAddress(wallet, { limit: 200, commitment: 'confirmed' }).send()
  const ok = sigs.filter((s) => !s.err)
  if (ok.length === 0) return null
  const first = ok[ok.length - 1]
  const tx = await rpc
    .getTransaction(first.signature, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' })
    .send()
  const memoLine = tx?.meta?.logMessages?.find((l) => l.includes('Memo (len')) ?? ''
  const m = memoLine.match(/"(?:SOLGO|PORPS) Byte run \S+ · (.*)"$/)
  const meta = { callsign: m?.[1] ?? 'byte', fundSig: first.signature, startedAt: Number(first.blockTime ?? runCreatedAt(runId)) }
  metaCache.set(runId, meta)
  return meta
}

async function readSettled(runId: string, n: number, pda: Address): Promise<Settled | 'unused' | 'pending'> {
  const key = `${runId}:${n}`
  const hit = settledCache.get(key)
  if (hit) return hit
  if (Date.now() - (unusedSeen.get(key) ?? 0) < 2_500) return 'unused'
  const sigs = (await rpc.getSignaturesForAddress(pda, { limit: 10, commitment: 'confirmed' }).send()).filter((s) => !s.err)
  if (sigs.length === 0) {
    unusedSeen.set(key, Date.now())
    return 'unused'
  }
  unusedSeen.delete(key)
  if (sigs.length < 2) return 'pending' // account closed but settle tx not indexed yet
  const fetchTx = (s: Signature) =>
    rpc.getTransaction(s, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }).send()
  const [openTx, settleTx] = await Promise.all([fetchTx(sigs[sigs.length - 1].signature), fetchTx(sigs[0].signature)])
  if (!openTx || !settleTx) return 'pending'
  // open: decode the open_position instruction data
  const keys = openTx.transaction.message.accountKeys as readonly string[]
  let open: ReturnType<ReturnType<typeof getOpenPositionInstructionDataDecoder>['decode']> | null = null
  for (const ix of openTx.transaction.message.instructions) {
    if (keys[ix.programIdIndex] !== SOLGO_PROGRAM_ADDRESS) continue
    const data = getBase58Encoder().encode(ix.data as string)
    if (OPEN_POSITION_DISCRIMINATOR.every((b, i) => data[i] === b)) open = getOpenPositionInstructionDataDecoder().decode(data)
  }
  if (!open) return 'pending'
  let won = false
  let refunded = false
  let payout = 0n
  for (const line of settleTx.meta?.logMessages ?? []) {
    if (!line.startsWith('Program data: ')) continue
    const data = new Uint8Array(getBase64Encoder().encode(line.slice(14)))
    if (POSITION_SETTLED_EVENT_DISCRIMINATOR.every((b, i) => data[i] === b)) {
      const ev = parsePositionSettledEvent(data)
      won = ev.won
      payout = ev.payout
    } else if (POSITION_REFUNDED_EVENT_DISCRIMINATOR.every((b, i) => data[i] === b)) {
      refunded = true
      payout = open.stake
    }
  }
  const s: Settled = {
    round: n,
    direction: open.direction === 0 ? 'up' : 'down',
    stakePlay: play(open.stake),
    seconds: Number(open.durationSecs),
    strikeUsd: round4(usdOf(open.strike, -8)),
    won,
    refunded,
    payoutPlay: play(payout),
    profitPlay: round4(play(payout) - play(open.stake)),
    settleUsd: settlePrices.get(pda) ?? null,
    openTx: explorerTx(sigs[sigs.length - 1].signature),
    settleTx: explorerTx(sigs[0].signature),
    settledAt: sigs[0].blockTime ? Number(sigs[0].blockTime) : null,
  }
  settledCache.set(key, s)
  return s
}

// ── snapshot ─────────────────────────────────────────────────────────────────
interface Snapshot {
  runId: string
  wallet: Address
  meta: Meta
  balance: bigint
  open: { n: number; pda: Address; p: Position; sig?: string } | null
  settled: Settled[]
  nextRound: number
  /** a round whose position closed but whose settle tx is not indexed yet */
  pending: boolean
  oracle: OracleRead
}

async function snapshot(runId: string): Promise<Snapshot> {
  const signer = await runSigner(runId)
  const wallet = signer.address
  const pdas = await Promise.all(Array.from({ length: C.maxRounds }, (_, i) => positionPda(wallet, i + 1)))
  const [meta, accounts, oracle] = await Promise.all([
    readMeta(runId, wallet),
    rpc.getMultipleAccounts([wallet, ...pdas], { encoding: 'base64', commitment: 'confirmed' }).send(),
    readOracle(),
  ])
  if (!meta) throw new GameError(`unknown run ${runId}: start a new one with POST /byte/v1/start`, 404)
  const balance = accounts.value[0]?.lamports ?? 0n
  let open: Snapshot['open'] = null
  const settled: Settled[] = []
  let nextRound = C.maxRounds + 1
  let pending = false
  for (let i = 0; i < C.maxRounds; i++) {
    const acc = accounts.value[i + 1]
    if (acc) {
      const p = getPositionDecoder().decode(new Uint8Array(getBase64Encoder().encode(acc.data[0])))
      open = { n: i + 1, pda: pdas[i], p }
      continue
    }
    const r = await readSettled(runId, i + 1, pdas[i])
    if (r === 'unused') {
      nextRound = i + 1
      break
    }
    if (r === 'pending') {
      // closed a moment ago; the settle tx is not indexed yet
      pending = true
      continue
    }
    settled.push(r)
  }
  return { runId, wallet, meta, balance, open, settled, nextRound, pending, oracle }
}

// ── side effects: settle due calls, sweep finished runs ──────────────────────
async function settleIfDue(s: Snapshot): Promise<string | null> {
  if (!s.open) return null
  const expiry = Number(s.open.p.expiry)
  if (now() < expiry || s.oracle.publishTime < expiry) return null
  if (settling.has(s.open.pda)) return null
  settling.add(s.open.pda)
  try {
    const house = await houseSigner()
    const ix = await getSettlePositionInstructionAsync({ user: s.wallet, position: s.open.pda, priceUpdate: SOL_USD_PUSH_FEED, nonce: BigInt(s.open.n) })
    settlePrices.set(s.open.pda, round4(s.oracle.usd))
    const sig = await sendAndConfirm(house, [ix], 4_000)
    log('info', 'byte settle', { runId: s.runId, round: s.open.n, sig })
    return sig
  } catch (e) {
    log('warn', 'byte settle failed (keeper may have settled it)', { runId: s.runId, error: String(e).slice(0, 200) })
    return null
  } finally {
    settling.delete(s.open.pda)
  }
}

function accounting(s: Snapshot) {
  const start = C.startPlay
  const realized = s.settled.reduce((a, r) => a + r.profitPlay, 0)
  const bankroll = round4(start + realized)
  const locked = s.open ? play(s.open.p.stake) : 0
  const available = round4(bankroll - locked)
  return { start, realized: round4(realized), bankroll, locked, available }
}

type FinishReason = 'all_rounds' | 'busted' | 'cashed_out' | 'timed_out'
function finishReason(s: Snapshot): FinishReason | null {
  if (s.open || s.pending) return null
  const a = accounting(s)
  if (s.settled.length >= C.maxRounds) return 'all_rounds'
  if (a.available < Math.min(...C.stakes)) return 'busted'
  if (s.balance === 0n) return 'cashed_out'
  if (now() > runCreatedAt(s.runId) + C.maxRunMinutes * 60) return 'timed_out'
  return null
}

const sweeping = new Set<string>()
async function sweep(s: Snapshot): Promise<string | null> {
  if (s.balance === 0n || sweeping.has(s.runId)) return null
  sweeping.add(s.runId)
  try {
    const house = await houseSigner()
    const run = await runSigner(s.runId)
    const sig = await sendAndConfirm(house, [transferIx(run, house.address, s.balance)], 4_000)
    log('info', 'byte sweep', { runId: s.runId, lamports: s.balance, sig })
    return sig
  } finally {
    sweeping.delete(s.runId)
  }
}

/** Read the run, settle anything due, sweep if finished, return the snapshot after those effects. */
export async function refresh(runId: string, startedAtMs = Date.now()): Promise<Snapshot> {
  // Byte times out a call at 12 s: only send a settle/sweep if there is room left to confirm it and re-read.
  const room = () => Date.now() - startedAtMs < 5_500
  let s = await snapshot(runId)
  if (room() && (await settleIfDue(s))) s = await snapshot(runId)
  const reason = finishReason(s)
  if (reason && s.balance > 0n && room()) {
    if (await sweep(s).catch((e) => (log('warn', 'byte sweep failed', { error: String(e) }), null))) s = await snapshot(runId)
  }
  return s
}

// ── actions ──────────────────────────────────────────────────────────────────
const startHits: number[] = []
const ipHits = new Map<string, number[]>()

export async function startRun(runId: string, callsign: string, ip: string): Promise<void> {
  const t = Date.now()
  const recentIp = (ipHits.get(ip) ?? []).filter((x) => t - x < 60_000)
  if (recentIp.length >= C.startsPerMinutePerIp) throw new GameError(`too many runs started from this address: max ${C.startsPerMinutePerIp} per minute`, 429)
  while (startHits.length && t - startHits[0] > 3_600_000) startHits.shift()
  if (startHits.length >= C.startsPerHour) throw new GameError(`the house is busy: max ${C.startsPerHour} runs per hour, try again later`, 429)
  const house = await houseSigner()
  const houseBal = (await rpc.getBalance(house.address, { commitment: 'confirmed' }).send()).value
  const fund = BigInt(C.startPlay) * LAMPORTS_PER_PLAY + C.rentBufferLamports
  if (houseBal < fund + C.minHouseLamports) throw new GameError('the house bankroll is low; the operator has been asked to top it up', 503)
  recentIp.push(t)
  ipHits.set(ip, recentIp)
  startHits.push(t)
  const run = await runSigner(runId)
  const name = callsign.replace(/[^\w .\-@#]/g, '').slice(0, 32) || 'byte'
  const sig = await sendAndConfirm(house, [transferIx(house, run.address, fund), memoIx(`PORPS Byte run ${runId} · ${name}`)])
  metaCache.set(runId, { callsign: name, fundSig: sig, startedAt: now() })
  log('info', 'byte start', { runId, wallet: run.address, callsign: name, sig })
}

export async function placeCall(runId: string, direction: 'up' | 'down', stakeIn: unknown, secondsIn: unknown): Promise<string> {
  const stake = Number(stakeIn)
  const seconds = Number(secondsIn ?? 30)
  if (!C.stakes.includes(stake)) throw new GameError(`stake must be one of ${C.stakes.join(', ')} PLAY, got ${String(stakeIn)}`)
  if (!C.durations.includes(seconds)) throw new GameError(`seconds must be one of ${C.durations.join(', ')}, got ${String(secondsIn)}`)
  const s = await refresh(runId)
  const reason = finishReason(s)
  if (reason) throw new GameError(`the run is over (${reason}); final score ${accounting(s).bankroll} PLAY`, 409)
  if (s.open) {
    const left = Math.max(0, Number(s.open.p.expiry) - now())
    throw new GameError(`round ${s.open.n} is still live (${left}s left, then the oracle settles it). Use wait, then call again.`, 409)
  }
  if (s.pending) throw new GameError('the last round is still settling on-chain; use wait, then call again', 409)
  const a = accounting(s)
  if (stake > a.available) throw new GameError(`not enough bankroll: stake ${stake} PLAY, you have ${a.available} PLAY`)
  const n = s.nextRound
  if (n > C.maxRounds) throw new GameError('previous round is still settling; use wait', 409)
  const run = await runSigner(runId)
  const house = await houseSigner()
  let lastErr: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    const oracle = attempt === 0 ? s.oracle : await readOracle(true)
    const ix = await getOpenPositionInstructionAsync({
      user: run,
      priceUpdate: SOL_USD_PUSH_FEED,
      assetIndex: 0,
      mode: 0,
      direction: direction === 'up' ? 0 : 1,
      strike: oracle.price, // strike = the live oracle price: UP wins above it, DOWN below it
      lower: 0n,
      upper: 0n,
      multiplier: UPDOWN_MULTIPLIER,
      durationSecs: BigInt(seconds),
      stake: BigInt(stake) * LAMPORTS_PER_PLAY,
      nonce: BigInt(n),
    })
    try {
      const sig = await sendAndConfirm(house, [ix])
      unusedSeen.delete(`${runId}:${n}`)
      log('info', 'byte call', { runId, round: n, direction, stake, seconds, sig })
      return sig
    } catch (e) {
      lastErr = e
      const msg = String(e)
      if (msg.includes('already in use')) throw new GameError(`round ${n} was already placed (repeated request); read the state`, 409)
      if (!(e instanceof ChainError) || !/BadBounds|StalePrice|PriceTooOld|blockhash/i.test(msg)) break
      await new Promise((r) => setTimeout(r, 600)) // the oracle moved between read and send: retry at the new price
    }
  }
  throw new GameError(`the call did not go through on devnet: ${String((lastErr as Error)?.message ?? lastErr)}`, 502)
}

export async function waitTurn(runId: string, secondsIn: unknown, t0 = Date.now()): Promise<void> {
  const max = Math.min(C.maxWaitSecs, Math.max(1, Number(secondsIn) || C.maxWaitSecs))
  const s = await snapshot(runId)
  if (!s.open) return
  const expiry = Number(s.open.p.expiry)
  // hold until expiry passes and a post-expiry oracle print lands, or the budget runs out
  while (Date.now() - t0 < max * 1000) {
    if (now() >= expiry) {
      const o = await readOracle()
      if (o.publishTime >= expiry) return
    }
    await new Promise((r) => setTimeout(r, 1500))
  }
}

export async function cashOut(runId: string): Promise<void> {
  const s = await refresh(runId)
  if (finishReason(s)) return // already over: idempotent
  if (s.open) throw new GameError(`round ${s.open.n} is still live; wait for it to settle, then cash_out`, 409)
  await sweep(s)
}

// ── public state ─────────────────────────────────────────────────────────────
export function render(s: Snapshot, opts: { lastAction?: string; error?: string } = {}) {
  const t = now()
  const a = accounting(s)
  const reason = finishReason(s)
  const finished = !!reason
  const o = s.oracle
  const oracleUsd = round4(o.usd)
  const results = s.settled.map((r) => ({ ...r }))
  // streaks
  let streak = 0
  let best = 0
  let run = 0
  for (const r of results) {
    if (r.refunded) continue
    run = r.won ? (run > 0 ? run + 1 : 1) : run < 0 ? run - 1 : -1
    best = Math.max(best, run)
  }
  streak = run
  const wins = results.filter((r) => r.won).length
  const losses = results.filter((r) => !r.won && !r.refunded).length

  let openCall = null as null | Record<string, unknown>
  let phase: 'ready_to_call' | 'call_live' | 'awaiting_oracle' | 'finished' = finished ? 'finished' : 'ready_to_call'
  if (s.open) {
    const p = s.open.p
    const strike = round4(usdOf(p.strike, o.exponent))
    const expiry = Number(p.expiry)
    const dir = p.direction === 0 ? 'up' : 'down'
    const diff = round4(oracleUsd - strike)
    const winningNow = dir === 'up' ? diff > 0 : diff < 0
    phase = t < expiry ? 'call_live' : 'awaiting_oracle'
    openCall = {
      round: s.open.n,
      direction: dir,
      stakePlay: play(p.stake),
      strikePrice: strike,
      seconds: Number(expiry - Number(p.openedAt)),
      secondsLeft: Math.max(0, expiry - t),
      expiresAt: expiry,
      oracleVsStrike: diff,
      winningAtCurrentOraclePrice: winningNow,
      payoutIfWinPlay: round4(play(p.stake) * WIN_RETURN),
      positionAccount: explorerAddress(s.open.pda),
    }
  }
  const last = results[results.length - 1]
  let lastEvent = `Run started for ${s.meta.callsign} with ${a.start} PLAY. Make your first call.`
  if (finished) {
    const label = { all_rounds: `all ${C.maxRounds} rounds played`, busted: 'bankroll too small for another call', cashed_out: 'cashed out', timed_out: 'time limit reached' }[reason!]
    lastEvent = `GAME OVER (${label}). Final bankroll ${a.bankroll} PLAY (${a.realized >= 0 ? '+' : ''}${a.realized}). ${wins}W-${losses}L.`
  } else if (openCall && phase === 'call_live') {
    lastEvent = `Round ${openCall.round}: ${String(openCall.direction).toUpperCase()} ${openCall.stakePlay} PLAY from $${openCall.strikePrice}. ${openCall.secondsLeft}s left, ${Number(openCall.oracleVsStrike) === 0 ? 'dead level with the strike' : `${openCall.winningAtCurrentOraclePrice ? 'winning' : 'losing'} by $${Math.abs(Number(openCall.oracleVsStrike)).toFixed(4)}`} on the oracle.`
  } else if (openCall) {
    lastEvent = `Round ${openCall.round} expired. Waiting for the next Pyth oracle print to settle it on-chain.`
  } else if (last) {
    lastEvent = `Round ${last.round} ${last.refunded ? 'REFUNDED' : last.won ? 'WON' : 'LOST'}: ${last.direction.toUpperCase()} ${last.stakePlay} PLAY from $${last.strikeUsd}${last.settleUsd ? `, settled at $${last.settleUsd}` : ''} -> ${last.profitPlay >= 0 ? '+' : ''}${last.profitPlay} PLAY.`
  }
  const canCall = !finished && !s.open && !s.pending && s.nextRound <= C.maxRounds
  const allowedActions = finished ? [] : s.open || s.pending ? ['wait'] : ['call_up', 'call_down', 'wait', 'cash_out']
  const outcome = !finished ? 'in_progress' : a.bankroll > a.start ? 'won' : a.bankroll < a.start ? 'lost' : 'even'
  const marketCtx = refSnapshot
  return {
    game: 'PORPS',
    runId: s.runId,
    callsign: s.meta.callsign,
    status: finished ? 'finished' : 'playing',
    finishReason: reason,
    outcome,
    score: a.bankroll,
    phase,
    canCall,
    allowedActions,
    nextStep: finished
      ? 'The run is over. Nothing else to do.'
      : s.open
        ? phase === 'call_live'
          ? 'Your call is live. Use wait until it settles.'
          : 'Expired, settling at the next oracle print (up to ~30s). Use wait.'
        : 'Pick call_up or call_down with a stake, or cash_out to lock in your bankroll.',
    lastEvent,
    lastAction: opts.lastAction ?? null,
    error: opts.error ?? null,
    bankroll: { startPlay: a.start, currentPlay: a.bankroll, profitPlay: a.realized, availablePlay: a.available, lockedInCallPlay: a.locked },
    rounds: { settled: results.length, max: C.maxRounds, remaining: Math.max(0, C.maxRounds - results.length - (s.open ? 1 : 0)), current: s.open?.n ?? null },
    record: { wins, losses, streak, bestWinStreak: best },
    rules: { stakesPlay: C.stakes, durationsSecs: C.durations, winPaysTimesStake: WIN_RETURN, tieLoses: true, onePlayEquals: '0.001 devnet SOL' },
    market: {
      asset: 'SOL/USD',
      oraclePrice: oracleUsd,
      oraclePublishedSecondsAgo: Math.max(0, t - o.publishTime),
      oracleUpdatesAboutEverySecs: ORACLE_CADENCE_SECS,
      referencePrice: marketCtx.usd,
      referenceMinusOracle: marketCtx.usd === null ? null : round4(marketCtx.usd - oracleUsd),
      change1mPct: pct(marketCtx.minuteCloses, 1),
      change5mPct: pct(marketCtx.minuteCloses, 5),
      change15mPct: pct(marketCtx.minuteCloses, 14),
      recentMinuteCloses: marketCtx.minuteCloses.slice(-10).map((c) => c.close),
    },
    openCall,
    results: results.map((r) => ({
      round: r.round,
      direction: r.direction,
      stakePlay: r.stakePlay,
      strikePrice: r.strikeUsd,
      settlePrice: r.settleUsd,
      result: r.refunded ? 'refunded' : r.won ? 'won' : 'lost',
      profitPlay: r.profitPlay,
      openTx: r.openTx,
      settleTx: r.settleTx,
    })),
    chain: {
      cluster: 'devnet',
      program: SOLGO_PROGRAM_ADDRESS,
      runWallet: explorerAddress(s.wallet),
      fundingTx: explorerTx(s.meta.fundSig),
      oracle: `Pyth SOL/USD push feed ${SOL_USD_PUSH_FEED}`,
    },
    serverTime: t,
  }
}

function pct(closes: { close: number }[], back: number): number | null {
  if (closes.length <= back) return null
  const a = closes[closes.length - 1 - back].close
  const b = closes[closes.length - 1].close
  return Math.round(((b - a) / a) * 100_000) / 1000
}

let refSnapshot: { usd: number | null; minuteCloses: { t: number; close: number }[] } = { usd: null, minuteCloses: [] }
export async function warmReference() {
  refSnapshot = await readReference().catch(() => refSnapshot)
}
export { oraclePrints }
export const referenceCandles = () => refSnapshot.minuteCloses
