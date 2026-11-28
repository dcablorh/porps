/**
 * LOCAL end-to-end proof for the gasless relayer + keeper.
 *
 *   1. start a validator:  scripts/local-validator.sh <solgo.so> /workspace/solgo-local-svc
 *   2. pnpm e2e:local
 *
 * A fresh player is funded with ONLY its stakes + the position-account rent (no
 * SOL for fees). It opens three bets through the relayer (wallet signs first,
 * relayer co-signs as fee payer). The keeper (spawned here as the real service)
 * must settle them with no further action:
 *   - SOL UP    (forged feed price never moves -> LOST, settle_position)
 *   - SOL RANGE (price stays inside the band   -> WON,  settle_position)
 *   - BTC RANGE (feed goes stale before expiry -> REFUNDED via refund_expired after the 300s grace)
 * It also checks the relayer refuses abusive transactions.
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
  type KeyPairSigner,
} from '@solana/kit'
import {
  fetchMaybeConfig,
  fetchPosition,
  findConfigPda,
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

const RPC_URL = process.env.RPC_URL ?? 'http://127.0.0.1:8999'
process.env.RPC_URL = RPC_URL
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
  await sendIxs(admin, [getTransferSolInstruction(admin, treasury, 1_000_000_000n)])

  // Fund the player with stakes + position rent ONLY (zero for fees).
  const positionRent = await rpc.getMinimumBalanceForRentExemption(8n + 173n).send()
  const bets = SKIP_REFUND ? 2n : 3n
  const funding = bets * (STAKE + positionRent)
  await sendIxs(admin, [getTransferSolInstruction(admin, player.address, funding)])
  const p0 = await balance(player.address)
  console.log(`player funded with ${sol(p0)} = ${bets} x (stake ${sol(STAKE)} + position rent ${sol(positionRent)})`)

  // Start the real relayer + keeper service.
  const svc = spawn('npx', ['tsx', 'src/index.ts'], {
    cwd: require('node:path').resolve(__dirname, '..'),
    env: { ...process.env, RPC_URL, PORT: String(PORT), FEE_PAYER_KEYPAIR: FEE_PAYER, KEEPER_INTERVAL_MS: '2000', MIN_FEE_PAYER_LAMPORTS: '10000000' },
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
  const noopRelayer = { address: relayer.address } as unknown as KeyPairSigner
  void noopRelayer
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
  ])).replace(/^(.{4})(.{8})/, '$1AAAAAAAA') // corrupt the player's signature bytes
  check((await sponsor(unsigned)).status === 400, 'rejects a tx without a valid player signature')

  // --- Sponsored bets ---
  const opened: { label: string; position: Address; expect: string }[] = []
  async function openBet(label: string, expect: string, args: Parameters<typeof getOpenPositionInstructionAsync>[0]) {
    const b64 = await buildWalletFirst(relayer.address, [await getOpenPositionInstructionAsync(args)])
    const r = await sponsor(b64)
    check(r.status === 200 && !!r.body.signature, `sponsored open_position ${label} -> ${r.body.signature ?? JSON.stringify(r.body)}`)
    const [position] = await findPositionPda({ user: player.address, nonce: args.nonce })
    opened.push({ label, position, expect })
  }
  const nonce = BigInt(Date.now())
  await openBet('SOL UP 20s', 'LOST', {
    user: player, priceUpdate: SOL_FEED, assetIndex: 0, mode: 0, direction: 0, strike: upDownStrike(solPrice, 0),
    lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER, durationSecs: 20n, stake: STAKE, nonce,
  })
  const band = rangeBounds(solPrice, 25)
  await openBet('SOL RANGE ±0.25% 20s', 'WON', {
    user: player, priceUpdate: SOL_FEED, assetIndex: 0, mode: 1, direction: 0, strike: 0n, ...band,
    multiplier: BigInt(rangeMultiplier(25, 20)), durationSecs: 20n, stake: STAKE, nonce: nonce + 1n,
  })
  if (!SKIP_REFUND) {
    const btc = (await readPriceUpdate(rpc, BTC_FEED))!
    const now = Math.floor(Date.now() / 1000)
    const dur = Math.max(20, btc.publishTime - now + 15) // expiry lands after the feed's last publish -> stale
    await openBet(`BTC RANGE ${dur}s (feed goes stale)`, 'REFUNDED', {
      user: player, priceUpdate: BTC_FEED, assetIndex: 1, mode: 1, direction: 0, strike: 0n, ...rangeBounds(btc.price, 50),
      multiplier: BigInt(rangeMultiplier(50, dur)), durationSecs: BigInt(dur), stake: STAKE, nonce: nonce + 2n,
    })
  }
  const pAfterOpen = await balance(player.address)
  check(pAfterOpen === p0 - bets * (STAKE + positionRent), `player paid stakes + rent only, zero fees (balance ${sol(pAfterOpen)})`)
  const rAfterOpen = await balance(relayer.address)
  console.log(`relayer paid ${sol(r0 - rAfterOpen)} in network fees for ${bets} sponsored opens`)

  // --- Wait for the keeper (no manual settle anywhere in this script) ---
  const deadline = Date.now() + (SKIP_REFUND ? 120_000 : 600_000)
  const done = new Map<string, string>()
  while (done.size < opened.length && Date.now() < deadline) {
    for (const o of opened) {
      if (done.has(o.position)) continue
      const p = await fetchPosition(rpc, o.position)
      if (p.data.status !== 0) {
        const st = ['OPEN', 'WON', 'LOST', 'REFUNDED'][p.data.status]
        done.set(o.position, st)
        console.log(`keeper settled ${o.label}: ${st}, payout ${sol(p.data.payout)}`)
        check(st === o.expect, `${o.label} expected ${o.expect}`)
      }
    }
    await sleep(3000)
  }
  check(done.size === opened.length, `keeper settled ${done.size}/${opened.length} positions automatically`)
  const pEnd = await balance(player.address)
  console.log(`player balance ${sol(p0)} -> ${sol(pEnd)}`)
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
