/**
 * End-to-end smoke test for the solgo program.
 *
 *   npx -y tsx anchor/scripts/smoke.ts          (run from app/)
 *
 * Env (no keys live in the repo):
 *   RPC_URL            default https://api.devnet.solana.com
 *   ADMIN_KEYPAIR      admin/deployer keypair JSON path (default ~/.config/solana/id.json)
 *   PLAYER_KEYPAIR     bettor keypair JSON path (default: ADMIN_KEYPAIR)
 *   PRICE_UPDATE       Pyth PriceUpdateV2 account used to open (default SOL/USD push feed)
 *   SETTLE_PRICE_UPDATE  account used to settle (default PRICE_UPDATE)
 *   DIRECTION          0 = UP, 1 = DOWN (default 0)
 *   DURATION_SECS      default 45
 *   STAKE_LAMPORTS     default 10_000_000 (0.01 SOL)
 *   TREASURY_TARGET_LAMPORTS  top the treasury up to this (default 200_000_000)
 *   MAX_STALENESS_SECS asset staleness set by upsert_asset (default 60)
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
  getSignatureFromTransaction,
  lamports,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Instruction,
  type KeyPairSigner,
} from '@solana/kit'
import { getTransferSolInstruction } from './system-transfer'
import {
  fetchMaybeConfig,
  fetchPosition,
  findConfigPda,
  findPositionPda,
  findTreasuryPda,
  getInitializeInstructionAsync,
  getOpenPositionInstructionAsync,
  getSettlePositionInstructionAsync,
  getUpsertAssetInstruction,
  SOLGO_PROGRAM_ADDRESS,
} from '../src/client/js'
import { decodePriceUpdateV2, SOL_USD_FEED_ID_HEX, SOL_USD_PUSH_FEED } from '../../src/features/solgo/data-access/pyth-push-feed'
import { UPDOWN_MULTIPLIER, upDownStrike } from '../../src/features/solgo/data-access/pricing'

const env = process.env
const RPC_URL = env.RPC_URL ?? 'https://api.devnet.solana.com'
const WS_URL = env.WS_URL ?? RPC_URL.replace(/^http/, 'ws').replace(':8899', ':8900')
const expand = (p: string) => p.replace(/^~/, homedir())
const ADMIN_KEYPAIR = expand(env.ADMIN_KEYPAIR ?? '~/.config/solana/id.json')
const PLAYER_KEYPAIR = expand(env.PLAYER_KEYPAIR ?? ADMIN_KEYPAIR)
const PRICE_UPDATE = address(env.PRICE_UPDATE ?? SOL_USD_PUSH_FEED)
const SETTLE_PRICE_UPDATE = address(env.SETTLE_PRICE_UPDATE ?? PRICE_UPDATE)
const DIRECTION = Number(env.DIRECTION ?? 0) as 0 | 1
const DURATION_SECS = Number(env.DURATION_SECS ?? 45)
const STAKE = BigInt(env.STAKE_LAMPORTS ?? 10_000_000)
const TREASURY_TARGET = BigInt(env.TREASURY_TARGET_LAMPORTS ?? 200_000_000)
const MAX_STALENESS = BigInt(env.MAX_STALENESS_SECS ?? 60)

const rpc = createSolanaRpc(RPC_URL)
const rpcSubscriptions = createSolanaRpcSubscriptions(WS_URL)
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions })
const explorer = (sig: string) =>
  RPC_URL.includes('devnet') ? `https://explorer.solana.com/tx/${sig}?cluster=devnet` : sig

async function loadSigner(path: string): Promise<KeyPairSigner> {
  return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(path, 'utf8'))))
}

async function send(label: string, payer: KeyPairSigner, ixs: Instruction[]): Promise<string> {
  const { value: blockhash } = await rpc.getLatestBlockhash().send()
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  const tx = await signTransactionMessageWithSigners(message)
  assertIsTransactionWithBlockhashLifetime(tx)
  await sendAndConfirm(tx, { commitment: 'confirmed' })
  const sig = getSignatureFromTransaction(tx)
  console.log(`${label}: ${explorer(sig)}`)
  return sig
}

async function readPrice(account: typeof PRICE_UPDATE) {
  const { value } = await rpc.getAccountInfo(account, { encoding: 'base64' }).send()
  if (!value) throw new Error(`price update account ${account} not found`)
  return decodePriceUpdateV2(Buffer.from(value.data[0], 'base64'))
}

const usd = (p: bigint, expo: number) => (Number(p) * 10 ** expo).toFixed(4)

async function main() {
  const admin = await loadSigner(ADMIN_KEYPAIR)
  const player = await loadSigner(PLAYER_KEYPAIR)
  console.log(`program ${SOLGO_PROGRAM_ADDRESS}\nrpc     ${RPC_URL}\nadmin   ${admin.address}\nplayer  ${player.address}`)

  // 1. Config: initialize once, then make sure SOL/USD is asset 0.
  const [configPda] = await findConfigPda()
  let config = await fetchMaybeConfig(rpc, configPda)
  if (!config.exists) {
    await send('initialize', admin, [await getInitializeInstructionAsync({ admin, feeBps: 200 })])
    config = await fetchMaybeConfig(rpc, configPda)
  }
  if (!config.exists) throw new Error('config missing after initialize')
  const asset0 = config.data.assets[0]
  if (!asset0 || asset0.maxStalenessSecs !== MAX_STALENESS || !asset0.enabled) {
    await send('upsert_asset SOL/USD', admin, [
      getUpsertAssetInstruction({
        config: configPda,
        admin,
        feedIdHex: SOL_USD_FEED_ID_HEX,
        pythFeedId: SOL_USD_PUSH_FEED,
        maxStalenessSecs: MAX_STALENESS,
        enabled: true,
      }),
    ])
  }

  // 2. Treasury liquidity so a win can be paid.
  const [treasury] = await findTreasuryPda()
  const { value: treasuryBal } = await rpc.getBalance(treasury).send()
  if (treasuryBal < TREASURY_TARGET) {
    await send(`fund treasury +${TREASURY_TARGET - treasuryBal} lamports`, admin, [
      getTransferSolInstruction(admin, treasury, TREASURY_TARGET - treasuryBal),
    ])
  }

  // 3. Open an UpDown position anchored to the on-chain price.
  const live = await readPrice(PRICE_UPDATE)
  const strike = upDownStrike(live.price, DIRECTION)
  const nonce = BigInt(Date.now())
  const [position] = await findPositionPda({ user: player.address, nonce })
  console.log(
    `open price $${usd(live.price, live.exponent)} → ${DIRECTION === 0 ? 'UP' : 'DOWN'} strike $${usd(strike, live.exponent)}, ` +
      `${Number(STAKE) / 1e9} SOL @ ${UPDOWN_MULTIPLIER / 1e4}x, ${DURATION_SECS}s`,
  )
  const before = (await rpc.getBalance(player.address).send()).value
  await send('open_position', player, [
    await getOpenPositionInstructionAsync({
      user: player,
      priceUpdate: PRICE_UPDATE,
      assetIndex: 0,
      mode: 0,
      direction: DIRECTION,
      strike,
      lower: 0n,
      upper: 0n,
      multiplier: UPDOWN_MULTIPLIER,
      durationSecs: BigInt(DURATION_SECS),
      stake: STAKE,
      nonce,
    }),
  ])
  const opened = await fetchPosition(rpc, position)
  console.log(`position ${position} expires at ${new Date(Number(opened.data.expiry) * 1000).toISOString()}`)

  // 4. Wait past expiry until the feed has a post-expiry price, then settle (permissionless; admin pays fees).
  const expiry = Number(opened.data.expiry)
  for (;;) {
    const now = Math.floor(Date.now() / 1000)
    const p = await readPrice(SETTLE_PRICE_UPDATE)
    if (now >= expiry + 2 && p.publishTime >= expiry) break
    await new Promise((r) => setTimeout(r, 3000))
  }
  const settlePrice = await readPrice(SETTLE_PRICE_UPDATE)
  await send('settle_position', admin, [
    await getSettlePositionInstructionAsync({
      user: player.address,
      position,
      priceUpdate: SETTLE_PRICE_UPDATE,
      nonce,
    }),
  ])
  const settled = await fetchPosition(rpc, position)
  const after = (await rpc.getBalance(player.address).send()).value
  const status = ['OPEN', 'WON', 'LOST', 'REFUNDED'][settled.data.status]
  console.log(
    `settle price ~$${usd(settlePrice.price, settlePrice.exponent)} → ${status}, payout ${Number(settled.data.payout) / 1e9} SOL ` +
      `(player balance ${Number(before) / 1e9} → ${Number(after) / 1e9} SOL)`,
  )
  void lamports
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e)
    process.exit(1)
  },
)
