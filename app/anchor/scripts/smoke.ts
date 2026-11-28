/**
 * End-to-end smoke test for the solgo program: every position kind plus attack checks.
 *
 *   npx -y tsx anchor/scripts/smoke.ts          (run from app/)
 *
 * Env (no keys live in the repo):
 *   RPC_URL               default https://api.devnet.solana.com
 *   ADMIN_KEYPAIR         admin/deployer keypair JSON path (default ~/.config/solana/id.json)
 *   PLAYER_KEYPAIR        bettor keypair JSON path (default: ADMIN_KEYPAIR)
 *   PRICE_UPDATE          Pyth PriceUpdateV2 account used to open (default SOL/USD push feed)
 *   SETTLE_PRICE_UPDATE   account used to settle (default PRICE_UPDATE). Localnet: a mock at +1%.
 *   LIQ_PRICE_UPDATE      localnet mock at +5% for the Moonshot early-liquidation test (skipped if unset)
 *   PIN_FEED              1 = pin asset 0 to PRICE_UPDATE (default 1 on devnet, 0 elsewhere; mocks need 0)
 *   MODES                 comma list of updown,range,lucky,moonshot,attacks (default: all;
 *                         on devnet 'attacks' only simulates, so it is safe)
 *   DURATION_SECS         UpDown/Range/Moonshot duration (default 30; Lucky is always >= 60)
 *   STAKE_LAMPORTS        default 10_000_000 (0.01 SOL)
 *   TREASURY_TARGET_LAMPORTS  top the treasury up to this (default 300_000_000)
 *   MAX_STALENESS_SECS    asset staleness set by upsert_asset (default 60)
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import {
  address,
  appendTransactionMessageInstructions,
  assertIsTransactionWithBlockhashLifetime,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
  type Signature,
} from '@solana/kit'
import { getTransferSolInstruction } from './system-transfer'
import {
  fetchMaybeConfig,
  fetchPosition,
  findConfigPda,
  findPositionPda,
  findTreasuryPda,
  getInitializeInstructionAsync,
  getLuckyRevealedEventDecoder,
  getOpenLuckyInstructionAsync,
  getOpenMoonshotInstructionAsync,
  getOpenPositionInstructionAsync,
  getPositionSettledEventDecoder,
  getRevealLuckyInstruction,
  getSettlePositionInstructionAsync,
  getUpsertAssetInstruction,
  LUCKY_REVEALED_EVENT_DISCRIMINATOR,
  POSITION_SETTLED_EVENT_DISCRIMINATOR,
  SOLGO_PROGRAM_ADDRESS,
} from '../src/client/js'
import { decodePriceUpdateV2, SOL_USD_FEED_ID_HEX, SOL_USD_PUSH_FEED } from '../../src/features/solgo/data-access/pyth-push-feed'
import { rangeBounds, rangeMultiplier, UPDOWN_MULTIPLIER, upDownStrike } from '../../src/features/solgo/data-access/pricing'
import { createLuckySecret, luckyCommitment, LUCKY_REVEAL_WINDOW_SECS } from '../../src/features/solgo/data-access/modes'

const env = process.env
const RPC_URL = env.RPC_URL ?? 'https://api.devnet.solana.com'
const IS_DEVNET = RPC_URL.includes('devnet')
const WS_URL = env.WS_URL ?? RPC_URL.replace(/^http/, 'ws').replace(':8899', ':8900')
const expand = (p: string) => p.replace(/^~/, homedir())
const ADMIN_KEYPAIR = expand(env.ADMIN_KEYPAIR ?? '~/.config/solana/id.json')
const PLAYER_KEYPAIR = expand(env.PLAYER_KEYPAIR ?? ADMIN_KEYPAIR)
const PRICE_UPDATE = address(env.PRICE_UPDATE ?? SOL_USD_PUSH_FEED)
const SETTLE_PRICE_UPDATE = address(env.SETTLE_PRICE_UPDATE ?? PRICE_UPDATE)
const LIQ_PRICE_UPDATE = env.LIQ_PRICE_UPDATE ? address(env.LIQ_PRICE_UPDATE) : null
const PIN_FEED = (env.PIN_FEED ?? (IS_DEVNET ? '1' : '0')) === '1'
const MODES = new Set((env.MODES ?? 'updown,range,lucky,moonshot,attacks').split(','))
const DURATION_SECS = Number(env.DURATION_SECS ?? 30)
const STAKE = BigInt(env.STAKE_LAMPORTS ?? 10_000_000)
const TREASURY_TARGET = BigInt(env.TREASURY_TARGET_LAMPORTS ?? 300_000_000)
const MAX_STALENESS = BigInt(env.MAX_STALENESS_SECS ?? 60)
const UNPINNED = address('11111111111111111111111111111111') // Pubkey::default()

const rpc = createSolanaRpc(RPC_URL)
const rpcSubscriptions = createSolanaRpcSubscriptions(WS_URL)
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions })
const link = (sig: string) => (IS_DEVNET ? `https://explorer.solana.com/tx/${sig}?cluster=devnet` : sig)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const sol = (l: bigint | number) => (Number(l) / 1e9).toFixed(6)

let failures = 0
const results: string[] = []
function check(label: string, ok: boolean, detail: string) {
  if (!ok) failures++
  const line = `${ok ? 'PASS' : 'FAIL'}  ${label} — ${detail}`
  results.push(line)
  console.log(line)
}

async function loadSigner(path: string): Promise<KeyPairSigner> {
  return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(path, 'utf8'))))
}

async function build(payer: KeyPairSigner, ixs: Instruction[]) {
  const { value: blockhash } = await rpc.getLatestBlockhash().send()
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  const tx = await signTransactionMessageWithSigners(message)
  assertIsTransactionWithBlockhashLifetime(tx)
  return tx
}

async function send(label: string, payer: KeyPairSigner, ixs: Instruction[]): Promise<Signature> {
  const tx = await build(payer, ixs)
  await sendAndConfirm(tx, { commitment: 'confirmed' })
  const sig = getSignatureFromTransaction(tx)
  console.log(`  ${label}: ${link(sig)}`)
  return sig
}

/** Simulate and return the program error message, or 'OK'. */
async function simulate(payer: KeyPairSigner, ixs: Instruction[]): Promise<string> {
  const tx = await build(payer, ixs)
  const sim = await rpc.simulateTransaction(getBase64EncodedWireTransaction(tx), { encoding: 'base64' }).send()
  if (!sim.value.err) return 'OK'
  const msg = (sim.value.logs ?? []).find((l) => l.includes('Error Message:'))
  return msg ? msg.replace(/.*Error Message: /, '').replace(/\.$/, '') : JSON.stringify(sim.value.err, (_, v) => (typeof v === 'bigint' ? v.toString() : v))
}

async function expectReject(label: string, payer: KeyPairSigner, ixs: Instruction[], want: string) {
  const got = await simulate(payer, ixs)
  check(`attack: ${label}`, got.includes(want), `rejected with "${got}"`)
}

/** Decode program events from a confirmed transaction's logs. */
async function events(sig: Signature) {
  for (let i = 0; i < 10; i++) {
    const tx = await rpc.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed', encoding: 'json' }).send()
    if (tx) {
      const datas = (tx.meta?.logMessages ?? [])
        .filter((l) => l.startsWith('Program data: '))
        .map((l) => new Uint8Array(Buffer.from(l.slice('Program data: '.length), 'base64')))
      const is = (d: Uint8Array, disc: ArrayLike<number>) => Array.from(disc).every((b, j) => d[j] === b)
      return {
        settled: datas.filter((d) => is(d, POSITION_SETTLED_EVENT_DISCRIMINATOR)).map((d) => getPositionSettledEventDecoder().decode(d))[0],
        revealed: datas.filter((d) => is(d, LUCKY_REVEALED_EVENT_DISCRIMINATOR)).map((d) => getLuckyRevealedEventDecoder().decode(d))[0],
      }
    }
    await sleep(500)
  }
  throw new Error(`transaction ${sig} not found`)
}

async function readPrice(account: Address) {
  const { value } = await rpc.getAccountInfo(account, { encoding: 'base64' }).send()
  if (!value) throw new Error(`price update account ${account} not found`)
  return decodePriceUpdateV2(Buffer.from(value.data[0], 'base64'))
}
const usd = (p: bigint, expo: number) => (Number(p) * 10 ** expo).toFixed(4)

let nonceCounter = BigInt(Date.now()) * 100n
const nextNonce = () => nonceCounter++

async function waitForSettlePrice(expiry: bigint, feed: Address) {
  for (;;) {
    const now = Math.floor(Date.now() / 1000)
    const p = await readPrice(feed)
    if (now >= Number(expiry) + 2 && p.publishTime >= Number(expiry)) return p
    await sleep(2000)
  }
}

async function settle(label: string, settler: KeyPairSigner, user: Address, nonce: bigint, feed: Address) {
  const [position] = await findPositionPda({ user, nonce })
  const sig = await send(`${label} settle`, settler, [
    await getSettlePositionInstructionAsync({ user, position, priceUpdate: feed, nonce }),
  ])
  const { settled } = await events(sig)
  const closed = !(await rpc.getAccountInfo(position, { encoding: 'base64' }).send()).value
  return { sig, settled, closed }
}

async function upsert(admin: KeyPairSigner, configPda: Address, pin: Address) {
  return getUpsertAssetInstruction({
    config: configPda,
    admin,
    feedIdHex: SOL_USD_FEED_ID_HEX,
    pythFeedId: pin,
    maxStalenessSecs: MAX_STALENESS,
    enabled: true,
  })
}

async function main() {
  const admin = await loadSigner(ADMIN_KEYPAIR)
  const player = await loadSigner(PLAYER_KEYPAIR)
  console.log(`program ${SOLGO_PROGRAM_ADDRESS}\nrpc     ${RPC_URL}\nadmin   ${admin.address}\nplayer  ${player.address}\npin     ${PIN_FEED ? PRICE_UPDATE : 'off'}`)

  // ── setup ──
  const [configPda] = await findConfigPda()
  let config = await fetchMaybeConfig(rpc, configPda)
  if (!config.exists) {
    await send('initialize', admin, [await getInitializeInstructionAsync({ admin, feeBps: 200 })])
    config = await fetchMaybeConfig(rpc, configPda)
  }
  if (!config.exists) throw new Error('config missing after initialize')
  const pin = PIN_FEED ? PRICE_UPDATE : UNPINNED
  const a0 = config.data.assets[0]
  if (!a0 || a0.maxStalenessSecs !== MAX_STALENESS || !a0.enabled || a0.pythFeed !== pin) {
    await send('upsert_asset SOL/USD', admin, [await upsert(admin, configPda, pin)])
  }
  const [treasury] = await findTreasuryPda()
  const { value: treasuryBal } = await rpc.getBalance(treasury).send()
  if (treasuryBal < TREASURY_TARGET) {
    await send(`fund treasury +${sol(TREASURY_TARGET - treasuryBal)} SOL`, admin, [
      getTransferSolInstruction(admin, treasury, TREASURY_TARGET - treasuryBal),
    ])
  }
  const live = await readPrice(PRICE_UPDATE)
  console.log(`open price $${usd(live.price, live.exponent)} (publish ${live.publishTime})`)
  const settleFeedPrice = await readPrice(SETTLE_PRICE_UPDATE)
  const P = live.price

  const flows: Promise<void>[] = []

  // ── UpDown: UP, strike +0.1% ──
  if (MODES.has('updown'))
    flows.push(
      (async () => {
        const nonce = nextNonce()
        const strike = upDownStrike(P, 0)
        await send('updown open UP', player, [
          await getOpenPositionInstructionAsync({
            user: player, priceUpdate: PRICE_UPDATE, assetIndex: 0, mode: 0, direction: 0, strike, lower: 0n, upper: 0n,
            multiplier: UPDOWN_MULTIPLIER, durationSecs: BigInt(DURATION_SECS), stake: STAKE, nonce,
          }),
        ])
        const [pos] = await findPositionPda({ user: player.address, nonce })
        const { data } = await fetchPosition(rpc, pos)
        const p = await waitForSettlePrice(data.expiry, SETTLE_PRICE_UPDATE)
        const r = await settle('updown', admin, player.address, nonce, SETTLE_PRICE_UPDATE)
        const expectWin = p.price > strike
        check('updown UP settles', r.settled?.won === expectWin && r.closed,
          `strike $${usd(strike, live.exponent)}, settle $${usd(p.price, p.exponent)} → ${r.settled?.won ? 'WON' : 'LOST'} payout ${sol(r.settled?.payout ?? 0n)} SOL, position closed=${r.closed}`)
      })(),
    )

  // ── Range: ±0.1% band, settled on the open feed (price inside band) ──
  if (MODES.has('range'))
    flows.push(
      (async () => {
        const nonce = nextNonce()
        const hw = 10
        const { lower, upper } = rangeBounds(P, hw)
        const multiplier = rangeMultiplier(hw, DURATION_SECS)
        await send(`range open ±0.1% @ ${multiplier / 1e4}x`, player, [
          await getOpenPositionInstructionAsync({
            user: player, priceUpdate: PRICE_UPDATE, assetIndex: 0, mode: 1, direction: 0, strike: 0n, lower, upper,
            multiplier, durationSecs: BigInt(DURATION_SECS), stake: STAKE, nonce,
          }),
        ])
        const [pos] = await findPositionPda({ user: player.address, nonce })
        const { data } = await fetchPosition(rpc, pos)
        const p = await waitForSettlePrice(data.expiry, PRICE_UPDATE)
        const r = await settle('range', admin, player.address, nonce, PRICE_UPDATE)
        const expectWin = p.price >= lower && p.price <= upper
        check('range settles', r.settled?.won === expectWin && r.closed,
          `band [$${usd(lower, live.exponent)}, $${usd(upper, live.exponent)}], settle $${usd(p.price, p.exponent)} → ${r.settled?.won ? 'WON' : 'LOST'} payout ${sol(r.settled?.payout ?? 0n)} SOL`)
      })(),
    )

  // ── Lucky: commit, wrong-secret reveal rejected, reveal, settle ──
  if (MODES.has('lucky'))
    flows.push(
      (async () => {
        const nonce = nextNonce()
        const secret = createLuckySecret()
        const commitment = await luckyCommitment(secret, player.address, nonce)
        const [position] = await findPositionPda({ user: player.address, nonce })
        await send('lucky open UP (commit)', player, [
          await getOpenLuckyInstructionAsync({
            user: player, position, priceUpdate: PRICE_UPDATE, assetIndex: 0, direction: 0, commitment,
            durationSecs: 60n, stake: STAKE, nonce,
          }),
        ])
        await expectReject('lucky settle before reveal', admin,
          [await getSettlePositionInstructionAsync({ user: player.address, position, priceUpdate: SETTLE_PRICE_UPDATE, nonce })], 'not revealed')
        await sleep(1500) // let at least one slot pass
        await expectReject('lucky reveal with wrong secret', admin,
          [getRevealLuckyInstruction({ revealer: admin, position, nonce, secret: createLuckySecret() })], 'does not match the commitment')
        const revealSig = await send('lucky reveal', admin, [getRevealLuckyInstruction({ revealer: admin, position, nonce, secret })])
        const { revealed } = await events(revealSig)
        console.log(`  lucky spin: slot ${revealed?.slot} index ${revealed?.tableIndex} → strike $${usd(revealed!.strike, live.exponent)} @ ${Number(revealed!.multiplier) / 1e4}x`)
        const { data } = await fetchPosition(rpc, position)
        const p = await waitForSettlePrice(data.expiry, SETTLE_PRICE_UPDATE)
        const r = await settle('lucky', admin, player.address, nonce, SETTLE_PRICE_UPDATE)
        check('lucky reveal + settle', r.settled?.won === p.price > revealed!.strike && r.closed,
          `spin ${revealed?.tableIndex}: strike $${usd(revealed!.strike, live.exponent)} ${Number(revealed!.multiplier) / 1e4}x, settle $${usd(p.price, p.exponent)} → ${r.settled?.won ? 'WON' : 'LOST'} payout ${sol(r.settled?.payout ?? 0n)} SOL`)
      })(),
      // Unrevealed Lucky is forfeit after the window.
      (async () => {
        const nonce = nextNonce()
        const secret = createLuckySecret()
        const commitment = await luckyCommitment(secret, player.address, nonce)
        const [position] = await findPositionPda({ user: player.address, nonce })
        await send('lucky-forfeit open', player, [
          await getOpenLuckyInstructionAsync({
            user: player, position, priceUpdate: PRICE_UPDATE, assetIndex: 0, direction: 1, commitment,
            durationSecs: 60n, stake: STAKE, nonce,
          }),
        ])
        await sleep((LUCKY_REVEAL_WINDOW_SECS + 3) * 1000)
        await expectReject('lucky reveal after window', admin,
          [getRevealLuckyInstruction({ revealer: admin, position, nonce, secret })], 'reveal window has passed')
        const r = await settle('lucky-forfeit', admin, player.address, nonce, SETTLE_PRICE_UPDATE)
        check('lucky unrevealed is forfeit', r.settled?.won === false && r.closed, `payout ${sol(r.settled?.payout ?? 0n)} SOL, closed=${r.closed}`)
      })(),
    )

  // ── Moonshot: long 5x settled at expiry; short 25x liquidated early ──
  if (MODES.has('moonshot')) {
    flows.push(
      (async () => {
        const nonce = nextNonce()
        const [position] = await findPositionPda({ user: player.address, nonce })
        await send('moonshot open LONG 5x', player, [
          await getOpenMoonshotInstructionAsync({
            user: player, position, priceUpdate: PRICE_UPDATE, assetIndex: 0, direction: 0, leverage: 5,
            durationSecs: BigInt(DURATION_SECS), stake: STAKE, nonce,
          }),
        ])
        if (settleFeedPrice.price > P)
          await expectReject('moonshot early settle while not liquidated', admin,
            [await getSettlePositionInstructionAsync({ user: player.address, position, priceUpdate: SETTLE_PRICE_UPDATE, nonce })], 'not yet expired')
        const { data } = await fetchPosition(rpc, position)
        const p = await waitForSettlePrice(data.expiry, SETTLE_PRICE_UPDATE)
        const r = await settle('moonshot', admin, player.address, nonce, SETTLE_PRICE_UPDATE)
        const movePct = ((Number(p.price) - Number(data.strike)) / Number(data.strike)) * 100
        check('moonshot long 5x settles', r.closed && r.settled !== undefined,
          `entry $${usd(data.strike, live.exponent)}, exit $${usd(p.price, p.exponent)} (${movePct.toFixed(3)}%) → payout ${sol(r.settled?.payout ?? 0n)} SOL on ${sol(STAKE)} stake`)
      })(),
    )
    if (LIQ_PRICE_UPDATE)
      flows.push(
        (async () => {
          const nonce = nextNonce()
          const [position] = await findPositionPda({ user: player.address, nonce })
          await send('moonshot open SHORT 25x (300s)', player, [
            await getOpenMoonshotInstructionAsync({
              user: player, position, priceUpdate: PRICE_UPDATE, assetIndex: 0, direction: 1, leverage: 25,
              durationSecs: 300n, stake: STAKE, nonce,
            }),
          ])
          const r = await settle('moonshot-liq', admin, player.address, nonce, LIQ_PRICE_UPDATE)
          check('moonshot short 25x liquidated before expiry', r.settled?.won === false && r.closed, `payout ${sol(r.settled?.payout ?? 0n)} SOL`)
        })(),
      )
  }

  // ── attacks (simulation only) ──
  if (MODES.has('attacks')) {
    const open = (o: Partial<Parameters<typeof getOpenPositionInstructionAsync>[0]>) =>
      getOpenPositionInstructionAsync({
        user: player, priceUpdate: PRICE_UPDATE, assetIndex: 0, mode: 0, direction: 0, strike: P + P / 1000n, lower: 0n, upper: 0n,
        multiplier: UPDOWN_MULTIPLIER, durationSecs: 30n, stake: STAKE, nonce: nextNonce(), ...o,
      } as Parameters<typeof getOpenPositionInstructionAsync>[0])
    await expectReject('UP strike below price (sure win)', player, [await open({ strike: P - P / 1000n })], 'bad price bounds')
    await expectReject('UpDown 20x', player, [await open({ multiplier: 200_000 })], 'multiplier outside')
    await expectReject('Range ±50% at 10x', player, [await open({ mode: 1, strike: 0n, lower: P / 2n, upper: (P * 3n) / 2n, multiplier: 100_000 })], 'multiplier outside')
    await expectReject('Range band not containing price', player, [await open({ mode: 1, strike: 0n, lower: P + 10n, upper: P * 2n, multiplier: 11_000 })], 'bad price bounds')
    const moon = async (leverage: number, stake = STAKE) =>
      getOpenMoonshotInstructionAsync({
        user: player, priceUpdate: PRICE_UPDATE, assetIndex: 0, direction: 0, leverage, durationSecs: 30n, stake, nonce: nextNonce(),
      })
    await expectReject('Moonshot leverage 7 (not a step)', player, [await moon(7)], 'leverage not in the allowed steps')
    await expectReject('Moonshot leverage 100', player, [await moon(100)], 'leverage not in the allowed steps')
    const nonce = nextNonce()
    await expectReject('Lucky 1 SOL (8x max > treasury)', player, [
      await getOpenLuckyInstructionAsync({
        user: player, priceUpdate: PRICE_UPDATE, assetIndex: 0, direction: 0,
        commitment: await luckyCommitment(createLuckySecret(), player.address, nonce), durationSecs: 60n, stake: 1_000_000_000n, nonce,
      }),
    ], 'treasury cannot cover')
    await expectReject('Lucky duration 30s (< 60s)', player, [
      await getOpenLuckyInstructionAsync({
        user: player, priceUpdate: PRICE_UPDATE, assetIndex: 0, direction: 0, commitment: new Uint8Array(32), durationSecs: 30n, stake: STAKE, nonce: nextNonce(),
      }),
    ], 'duration outside')
    // Price-account pin: pinned asset rejects any other PriceUpdateV2 account.
    if (PIN_FEED) {
      if (SETTLE_PRICE_UPDATE !== PRICE_UPDATE)
        await expectReject('pinned feed: other price account', player, [await open({ priceUpdate: SETTLE_PRICE_UPDATE })], 'not the pinned feed account')
    } else if (!IS_DEVNET && SETTLE_PRICE_UPDATE !== PRICE_UPDATE) {
      await Promise.all(flows) // don't change the pin while flows settle on the mock feed
      flows.length = 0
      await send('pin asset to open feed', admin, [await upsert(admin, configPda, PRICE_UPDATE)])
      await expectReject('pinned feed: other price account', player, [await open({ priceUpdate: SETTLE_PRICE_UPDATE })], 'not the pinned feed account')
      check('pinned feed: pinned account accepted', (await simulate(player, [await open({})])) === 'OK', 'open on pinned account simulates OK')
      await send('unpin asset', admin, [await upsert(admin, configPda, UNPINNED)])
    }
  }

  await Promise.all(flows)
  console.log(`\n${results.length - failures}/${results.length} checks passed`)
  if (failures) process.exit(1)
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e)
    process.exit(1)
  },
)
