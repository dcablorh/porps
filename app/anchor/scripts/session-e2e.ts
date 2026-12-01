/**
 * Devnet end-to-end of the SESSION WALLET flow, exactly as the app does it minus MWA.
 *
 *   npx -y tsx anchor/scripts/session-e2e.ts          (run from app/)
 *
 * 1. MAIN wallet (stands in for the MWA wallet) funds a fresh ephemeral session key: one transfer.
 * 2. The session key signs N bets locally; the hosted relayer co-signs as fee payer (/v1/sponsor).
 * 3. The keeper settles them (payouts + position rent go to the session key).
 * 4. Sweep: the session key sends everything minus the 5,000-lamport fee back to MAIN.
 *
 * Env: RPC_URL (default devnet), MAIN_KEYPAIR (default /home/box/solgo-keys/player.json),
 *      RELAYER_URL (default https://solgo-relayer-sigma.vercel.app), BUDGET_SOL (0.1),
 *      STAKE_LAMPORTS (5_000_000 = 5 PLAY), DURATION_SECS (30), BETS (3)
 */
import { readFileSync } from 'node:fs'
import { createKeyPairSignerFromBytes, createSolanaRpc, getBase64EncodedWireTransaction, type Address, type Instruction } from '@solana/kit'
import { findPositionPda, getOpenPositionInstructionAsync } from '../src/client/js'
import {
  buildSigned,
  newSessionSeed,
  sendAndConfirmWire,
  sessionFundingLamports,
  sessionSignerFromSeed,
  solToLamports,
  sweepableLamports,
  transferSolInstruction,
} from '../../src/features/session/session-core'
import { fetchPushFeedPrice, SOL_USD_PUSH_FEED } from '../../src/features/solgo/data-access/pyth-push-feed'
import { rangeBounds, rangeMultiplier, UPDOWN_MULTIPLIER, upDownStrike } from '../../src/features/solgo/data-access/pricing'

const env = process.env
const rpc = createSolanaRpc(env.RPC_URL ?? 'https://api.devnet.solana.com')
const RELAYER = (env.RELAYER_URL ?? 'https://solgo-relayer-sigma.vercel.app').replace(/\/$/, '')
const BUDGET = solToLamports(Number(env.BUDGET_SOL ?? 0.1))
const STAKE = BigInt(env.STAKE_LAMPORTS ?? 5_000_000)
const DURATION = BigInt(env.DURATION_SECS ?? 30)
const BETS = Number(env.BETS ?? 3)
const tx = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`
const sol = (l: bigint) => `${(Number(l) / 1e9).toFixed(9)} SOL`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const balance = async (a: Address) => (await rpc.getBalance(a, { commitment: 'confirmed' }).send()).value

async function main() {
  const main = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(env.MAIN_KEYPAIR ?? '/home/box/solgo-keys/player.json', 'utf8'))))
  const session = sessionSignerFromSeed(newSessionSeed())
  const { feePayer } = (await (await fetch(`${RELAYER}/v1/config`)).json()) as { feePayer: Address }
  const main0 = await balance(main.address)
  console.log(`main    ${main.address} ${sol(main0)}\nsession ${session.address} (ephemeral, never written to disk)\nrelayer ${RELAYER} feePayer ${feePayer}`)

  // 1. fund (the one MWA prompt in the app)
  const fund = sessionFundingLamports(BUDGET)
  const { wire: fundWire } = await buildSigned(rpc as never, main.address, [transferSolInstruction(main.address, session.address, fund)], [main])
  const fundSig = await sendAndConfirmWire(rpc as never, fundWire)
  console.log(`1 FUND  main -> session ${sol(fund)}: ${tx(fundSig)}`)
  const s0 = await balance(session.address)

  // 2. bets signed only by the session key, fee sponsored by the relayer
  const price = await fetchPushFeedPrice(rpc as never, SOL_USD_PUSH_FEED)
  const base = BigInt(Date.now())
  const bets: { label: string; build: (n: bigint) => Promise<Instruction> }[] = [
    { label: `UP ${DURATION}s`, build: (n) => getOpenPositionInstructionAsync({ user: session, priceUpdate: SOL_USD_PUSH_FEED, assetIndex: 0, mode: 0, direction: 0, strike: upDownStrike(price.price, 0), lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER, durationSecs: DURATION, stake: STAKE, nonce: n }) },
    { label: `DOWN ${DURATION}s`, build: (n) => getOpenPositionInstructionAsync({ user: session, priceUpdate: SOL_USD_PUSH_FEED, assetIndex: 0, mode: 0, direction: 1, strike: upDownStrike(price.price, 1), lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER, durationSecs: DURATION, stake: STAKE, nonce: n }) },
    { label: `RANGE ±0.25% ${DURATION}s`, build: (n) => getOpenPositionInstructionAsync({ user: session, priceUpdate: SOL_USD_PUSH_FEED, assetIndex: 0, mode: 1, direction: 0, strike: 0n, ...rangeBounds(price.price, 25), multiplier: BigInt(rangeMultiplier(25, Number(DURATION))), durationSecs: DURATION, stake: STAKE, nonce: n }) },
  ]
  const positions: Address[] = []
  for (let i = 0; i < BETS; i++) {
    const bet = bets[i % bets.length]
    const nonce = base + BigInt(i)
    const { transaction } = await buildSigned(rpc as never, feePayer, [await bet.build(nonce)], [session])
    const r = await fetch(`${RELAYER}/v1/sponsor`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ transaction: getBase64EncodedWireTransaction(transaction) }) })
    const body = (await r.json()) as { signature?: string; error?: string }
    if (r.status !== 200 || !body.signature) throw new Error(`sponsor ${bet.label}: ${r.status} ${JSON.stringify(body)}`)
    positions.push((await findPositionPda({ user: session.address, nonce }))[0])
    console.log(`2 BET   ${bet.label} signed by session key, sponsored: ${tx(body.signature)}`)
  }
  const s1 = await balance(session.address)
  console.log(`  session ${sol(s0)} -> ${sol(s1)} after ${BETS} bets (stakes + position rent; no fees)`)

  // 3. keeper settles (closes each position, pays the session key)
  const t0 = Date.now()
  const settled = new Map<Address, string>()
  while (settled.size < positions.length && Date.now() - t0 < 300_000) {
    await sleep(4000)
    for (const p of positions) {
      if (settled.has(p)) continue
      const { value } = await rpc.getAccountInfo(p, { encoding: 'base64', commitment: 'confirmed' }).send()
      if (value) continue
      const sigs = await rpc.getSignaturesForAddress(p, { limit: 5, commitment: 'confirmed' }).send()
      settled.set(p, sigs[0]?.signature ?? '?')
      console.log(`3 SETTLE ${p} by keeper: ${tx(sigs[0]?.signature ?? '?')}`)
    }
  }
  if (settled.size < positions.length) throw new Error(`only ${settled.size}/${positions.length} settled in 5 min (is the keeper running?)`)
  const s2 = await balance(session.address)
  console.log(`  session after settlement ${sol(s2)} (net result ${sol(s2 - s0)})`)

  // 4. sweep everything back (session pays its own base fee; account ends at 0)
  const amount = sweepableLamports(s2)
  const { wire } = await buildSigned(rpc as never, session.address, [transferSolInstruction(session.address, main.address, amount)], [session])
  const sweepSig = await sendAndConfirmWire(rpc as never, wire)
  const s3 = await balance(session.address)
  const main1 = await balance(main.address)
  console.log(`4 SWEEP session -> main ${sol(amount)}: ${tx(sweepSig)}`)
  console.log(`  session left ${sol(s3)}; main ${sol(main0)} -> ${sol(main1)} (delta ${sol(main1 - main0)} = bet result - 2 x 5000 fees)`)
  process.exit(s3 === 0n ? 0 : 1)
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
