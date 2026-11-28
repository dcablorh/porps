/**
 * LOCAL end-to-end proof for the gasless relayer + keeper.
 *
 *   1. start a validator:  scripts/local-validator.sh <solgo.so> /workspace/solgo-local-svc
 *   2. pnpm e2e:local
 *
 * A fresh player is funded with ONLY its stakes + the position-account rent (no
 * SOL for fees). It opens bets through the relayer (wallet signs first, relayer
 * co-signs as fee payer). The keeper (spawned here as the real service) must
 * settle all of them with no further action from the player:
 *   - SOL UP 20s        (forged feed price never moves -> LOST)
 *   - SOL RANGE 20s     (price stays inside the band   -> WON)
 *   - SOL MOONSHOT 5x   (flat price, value = stake     -> WON, payout = stake)
 *   - SOL LUCKY 60s     revealed through the relayer (sponsored reveal_lucky), then settled after expiry
 *   - SOL LUCKY 60s     never revealed -> keeper forfeits it after the 30s window (LOST)
 *   - BTC RANGE         (feed goes stale before expiry -> REFUNDED via refund_expired after the 300s grace)
 * Positions close on settle, so outcomes are read from the relayer's /v1/history
 * (built from program events). Rent comes back, so the player's final balance must
 * equal funding - stakes + payouts exactly: zero fees paid. Also checks the relayer
 * refuses abusive transactions.
 *
 * Env: RPC_URL (default http://127.0.0.1:8999), WORKDIR (default /workspace/solgo-local-svc),
 *      FEE_PAYER_KEYPAIR (default /home/box/solgo-keys/relayer.json), SKIP_REFUND=1 to skip the ~6 min refund wait.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import {
  address,
  airdropFactory,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  lamports,
  partiallySignTransactionMessageWithSigners,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from '@solana/kit'
import {
  fetchMaybeConfig,
  findConfigPda,
  getOpenLuckyInstructionAsync,
  getOpenMoonshotInstructionAsync,
  getRevealLuckyInstruction,
  findPositionPda,
  findTreasuryPda,
  getInitializeInstructionAsync,
  getOpenPositionInstructionAsync,
  getUpsertAssetInstruction,
} from '../src/solgo'
import { readPriceUpdate } from '../src/pyth'
import { sendIxs } from '../src/send'
import { rangeBounds, rangeMultiplier, UPDOWN_MULTIPLIER, upDownStrike } from '../../../app/src/features/solgo/data-access/pricing'
import { getTransferSolInstruction } from '../../../app/anchor/scripts/system-transfer'
import { createLuckySecret, luckyCommitment } from '../../../app/src/features/solgo/data-access/modes'

// src/rpc.ts reads RPC_URL at import time, so it must come from the environment (see the e2e:local script).
if (!process.env.RPC_URL) throw new Error('set RPC_URL (pnpm e2e:local sets http://127.0.0.1:8999)')
const RPC_URL = process.env.RPC_URL
const WORKDIR = process.env.WORKDIR ?? '/workspace/solgo-local-svc'
const FEE_PAYER = process.env.FEE_PAYER_KEYPAIR ?? '/home/box/solgo-keys/relayer.json'
const PORT = 8788
const RELAYER = `http://127.0.0.1:${PORT}`
const SOL_FEED = address('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE')
const BTC_FEED = address(readFileSync(`${WORKDIR}/btc-feed.pubkey`, 'utf8').trim())
const SOL_ID = 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d'
const BTC_ID = 'e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43'
const STAKE = 10_000_000n // 10 PLAY = 0.01 SOL
const SKIP_REFUND = process.env.SKIP_REFUND === '1'

const rpc = createSolanaRpc(RPC_URL)
const rpcSubscriptions = createSolanaRpcSubscriptions(RPC_URL.replace(/^http/, 'ws').replace(':8999', ':9000'))
const airdrop = airdropFactory({ rpc, rpcSubscriptions })
const sol = (l: bigint) => `${(Number(l) / 1e9).toFixed(9)} SOL`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failures++
}
const balance = async (a: Address) => (await rpc.getBalance(a, { commitment: 'confirmed' }).send()).value

async function buildWalletFirst(feePayer: Address, ixs: Instruction[]) {
  const { value: bh } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  // This is what the app does with MWA signTransactions: only the player signs.
  return getBase64EncodedWireTransaction(await partiallySignTransactionMessageWithSigners(msg))
}

async function sponsor(b64: string) {
  const res = await fetch(`${RELAYER}/v1/sponsor`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ transaction: b64 }),
  })
  return { status: res.status, body: (await res.json()) as { signature?: string; error?: string } }
}

async function main() {
  const relayer = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(FEE_PAYER, 'utf8'))))
  const admin = await generateKeyPairSigner()
  const player = await generateKeyPairSigner()
  console.log(`rpc ${RPC_URL}\nrelayer ${relayer.address}\nadmin ${admin.address}\nplayer ${player.address}`)
  await airdrop({ recipientAddress: admin.address, lamports: lamports(5_000_000_000n), commitment: 'confirmed' })
  if ((await balance(relayer.address)) < 1_000_000_000n)
    await airdrop({ recipientAddress: relayer.address, lamports: lamports(2_000_000_000n), commitment: 'confirmed' })
  for (let i = 0; i < 40 && ((await balance(admin.address)) === 0n || (await balance(relayer.address)) === 0n); i++) await sleep(500)
  console.log(`admin ${sol(await balance(admin.address))}, relayer ${sol(await balance(relayer.address))}`)

  // Program setup (admin pays).
  const [configPda] = await findConfigPda()
  if (!(await fetchMaybeConfig(rpc, configPda)).exists)
    await sendIxs(admin, [await getInitializeInstructionAsync({ admin, feeBps: 200 })])
  const cfg = await fetchMaybeConfig(rpc, configPda)
  if (!cfg.exists) throw new Error('no config')
  const cfgAdmin = cfg.data.admin
  if (cfgAdmin !== admin.address) throw new Error('validator already initialized by another admin; restart it with --reset')
  for (const [id, feed] of [
    [SOL_ID, SOL_FEED],
    [BTC_ID, BTC_FEED],
  ] as const)
    await sendIxs(admin, [
      getUpsertAssetInstruction({ config: configPda, admin, feedIdHex: id, pythFeedId: feed, maxStalenessSecs: 60n, enabled: true }),
    ])
  const [treasury] = await findTreasuryPda()
  await sendIxs(admin, [getTransferSolInstruction(admin, treasury, 3_000_000_000n)])

  // Fund the player with stakes + position rent ONLY (zero for fees).
  const positionRent = await rpc.getMinimumBalanceForRentExemption(8n + 173n).send()
  const bets = SKIP_REFUND ? 5n : 6n
  const funding = bets * (STAKE + positionRent)
  await sendIxs(admin, [getTransferSolInstruction(admin, player.address, funding)])
  const p0 = await balance(player.address)
  console.log(`player funded with ${sol(p0)} = ${bets} x (stake ${sol(STAKE)} + position rent ${sol(positionRent)})`)

  // Start the real relayer + keeper service.
  const svc = spawn('npx', ['tsx', 'src/index.ts'], {
    cwd: require('node:path').resolve(__dirname, '..'),
    env: { ...process.env, RPC_URL, WS_URL: RPC_URL.replace(/^http/, 'ws').replace(':8999', ':9000'), PORT: String(PORT), FEE_PAYER_KEYPAIR: FEE_PAYER, KEEPER_INTERVAL_MS: '2000', RATE_LIMIT_PER_MINUTE: '8', MIN_FEE_PAYER_LAMPORTS: '10000000' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const svcLog: string[] = []
  svc.stdout.on('data', (d) => svcLog.push(String(d)))
  svc.stderr.on('data', (d) => svcLog.push(String(d)))
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${RELAYER}/health`)).ok) break
    } catch {}
    await sleep(500)
  }
  const cfgRes = (await (await fetch(`${RELAYER}/v1/config`)).json()) as { feePayer: Address }
  check(cfgRes.feePayer === relayer.address, `relayer /v1/config feePayer = ${cfgRes.feePayer}`)
  const r0 = await balance(relayer.address)

  // --- Abuse checks (each must be rejected before signing) ---
  const solPrice = (await readPriceUpdate(rpc, SOL_FEED))!.price
  const evil1 = await buildWalletFirst(relayer.address, [getTransferSolInstruction(player, admin.address, 1n)])
  check((await sponsor(evil1)).status === 400, 'rejects a non-SOLGO instruction (system transfer)')
  const badFeePayer = await buildWalletFirst(admin.address, [
    await getOpenPositionInstructionAsync({
      user: player, priceUpdate: SOL_FEED, assetIndex: 0, mode: 0, direction: 0, strike: upDownStrike(solPrice, 0),
      lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER, durationSecs: 20n, stake: STAKE, nonce: 1n,
    }),
  ])
  check((await sponsor(badFeePayer)).status === 400, 'rejects a tx whose fee payer is not the relayer')
  const unsigned = (await buildWalletFirst(relayer.address, [
    await getOpenPositionInstructionAsync({
      user: player, priceUpdate: SOL_FEED, assetIndex: 0, mode: 0, direction: 0, strike: upDownStrike(solPrice, 0),
      lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER, durationSecs: 20n, stake: STAKE, nonce: 2n,
    }),
  ])).replace(/^(.{100})(.{8})/, '$1AAAAAAAA') // corrupt bytes inside the player's signature (slot 1, bytes 65..128)
  const badSig = await sponsor(unsigned)
  check(badSig.status === 400, `rejects a tx without a valid player signature (${badSig.status} ${badSig.body.error})`)

  // --- Sponsored bets ---
  const opened: { label: string; position: Address; expect: string }[] = []
  async function openBet(label: string, expect: string, ix: Instruction, n: bigint) {
    const r = await sponsor(await buildWalletFirst(relayer.address, [ix]))
    check(r.status === 200 && !!r.body.signature, `sponsored ${label} -> ${r.body.signature ?? JSON.stringify(r.body)}`)
    const [position] = await findPositionPda({ user: player.address, nonce: n })
    if (r.status === 200) opened.push({ label, position, expect })
    return position
  }
  const base = BigInt(Date.now())
  const pos = async (n: bigint) => (await findPositionPda({ user: player.address, nonce: n }))[0]
  await openBet('open_position SOL UP 20s', 'LOST', await getOpenPositionInstructionAsync({
    user: player, priceUpdate: SOL_FEED, assetIndex: 0, mode: 0, direction: 0, strike: upDownStrike(solPrice, 0),
    lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER, durationSecs: 20n, stake: STAKE, nonce: base,
  }), base)
  await openBet('open_position SOL RANGE ±0.25% 20s', 'WON', await getOpenPositionInstructionAsync({
    user: player, priceUpdate: SOL_FEED, assetIndex: 0, mode: 1, direction: 0, strike: 0n, ...rangeBounds(solPrice, 25),
    multiplier: BigInt(rangeMultiplier(25, 20)), durationSecs: 20n, stake: STAKE, nonce: base + 1n,
  }), base + 1n)
  await openBet('open_moonshot SOL 5x long 20s', 'WON', await getOpenMoonshotInstructionAsync({
    user: player, position: await pos(base + 2n), priceUpdate: SOL_FEED, assetIndex: 0, direction: 0, leverage: 5,
    durationSecs: 20n, stake: STAKE, nonce: base + 2n,
  }), base + 2n)
  const secret = createLuckySecret()
  await openBet('open_lucky SOL UP 60s (revealed)', 'LOST', await getOpenLuckyInstructionAsync({
    user: player, position: await pos(base + 3n), priceUpdate: SOL_FEED, assetIndex: 0, direction: 0,
    commitment: await luckyCommitment(secret, player.address, base + 3n), durationSecs: 60n, stake: STAKE, nonce: base + 3n,
  }), base + 3n)
  await openBet('open_lucky SOL UP 60s (never revealed)', 'LOST', await getOpenLuckyInstructionAsync({
    user: player, position: await pos(base + 4n), priceUpdate: SOL_FEED, assetIndex: 0, direction: 0,
    commitment: await luckyCommitment(createLuckySecret(), player.address, base + 4n), durationSecs: 60n, stake: STAKE, nonce: base + 4n,
  }), base + 4n)
  await sleep(1500) // reveal must land at least one slot after the commit
  const rev = await sponsor(await buildWalletFirst(relayer.address, [
    getRevealLuckyInstruction({ revealer: player, position: await pos(base + 3n), nonce: base + 3n, secret }),
  ]))
  check(rev.status === 200, `sponsored reveal_lucky -> ${rev.body.signature ?? JSON.stringify(rev.body)}`)
  if (!SKIP_REFUND) {
    const btc = (await readPriceUpdate(rpc, BTC_FEED))!
    const now = Math.floor(Date.now() / 1000)
    const dur = Math.max(20, btc.publishTime - now + 15) // expiry lands after the feed's last publish -> stale
    await openBet(`open_position BTC RANGE ${dur}s (feed goes stale)`, 'REFUNDED', await getOpenPositionInstructionAsync({
      user: player, priceUpdate: BTC_FEED, assetIndex: 1, mode: 1, direction: 0, strike: 0n, ...rangeBounds(btc.price, 50),
      multiplier: BigInt(rangeMultiplier(50, dur)), durationSecs: BigInt(dur), stake: STAKE, nonce: base + 5n,
    }), base + 5n)
  }
  const pAfterOpen = await balance(player.address)
  check(pAfterOpen === p0 - bets * (STAKE + positionRent), `player paid stakes + rent only, zero fees (balance ${sol(pAfterOpen)})`)
  console.log(`relayer paid ${sol(r0 - (await balance(relayer.address)))} in network fees for ${bets} opens + 1 reveal (+ keeper settles so far)`)

  // --- Wait for the keeper (no settle call anywhere in this script) ---
  const deadline = Date.now() + (SKIP_REFUND ? 180_000 : 600_000)
  const done = new Map<string, { status: string; payout: bigint }>()
  while (done.size < opened.length && Date.now() < deadline) {
    const h = (await (await fetch(`${RELAYER}/v1/history?user=${player.address}`)).json()) as {
      entries: { position: string; status: string; payout?: string; lucky?: unknown; settleSig?: string }[]
    }
    for (const o of opened) {
      if (done.has(o.position)) continue
      const e = h.entries.find((x) => x.position === o.position)
      if (!e || !['WON', 'LOST', 'REFUNDED'].includes(e.status)) continue
      const closed = !(await rpc.getAccountInfo(o.position, { commitment: 'confirmed' }).send()).value
      const payout = BigInt(e.payout ?? 0)
      done.set(o.position, { status: e.status, payout })
      console.log(`keeper settled ${o.label}: ${e.status}, payout ${sol(payout)}, account closed=${closed}, tx ${e.settleSig}${e.lucky ? ` lucky=${JSON.stringify(e.lucky)}` : ''}`)
      const ok = o.label.includes('(revealed)') ? !!e.lucky && (e.status === 'WON' || e.status === 'LOST') : e.status === o.expect
      check(ok && closed, `${o.label} expected ${o.label.includes('(revealed)') ? 'LuckyRevealed indexed, then WON or LOST' : o.expect}, account closed`)
    }
    await sleep(3000)
  }
  check(done.size === opened.length, `keeper settled ${done.size}/${opened.length} positions automatically`)
  const pEnd = await balance(player.address)
  const payouts = [...done.values()].reduce((a, d) => a + d.payout, 0n)
  const expected = p0 - bets * STAKE + payouts
  check(pEnd === expected, `player final ${sol(pEnd)} == funding - stakes + payouts (${sol(expected)}): rent returned, zero fees`)
  // Rate limit (8/min in this run): hammer with unaffordable 1 SOL stakes (each is refused by
  // simulation, 422, but still counts) until the relayer answers 429.
  let limited = 0
  for (let i = 0; i < 10 && !limited; i++) {
    const r = await sponsor(await buildWalletFirst(relayer.address, [
      await getOpenPositionInstructionAsync({
        user: player, priceUpdate: SOL_FEED, assetIndex: 0, mode: 0, direction: 0, strike: upDownStrike(solPrice, 0),
        lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER, durationSecs: 20n, stake: 1_000_000_000n, nonce: base + 100n + BigInt(i),
      }),
    ]))
    if (r.status === 429) limited = i + 1
  }
  check(limited > 0, `per-wallet rate limit returns 429 (after ${limited} extra attempts)`)
  const health = await (await fetch(`${RELAYER}/health`)).json()
  console.log('relayer /health:', JSON.stringify(health))
  svc.kill('SIGTERM')
  console.log('\n--- service log (tail) ---\n' + svcLog.join('').split('\n').slice(-25).join('\n'))
  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
