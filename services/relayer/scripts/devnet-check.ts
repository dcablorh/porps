/**
 * Live devnet check of the relayer + keeper (spends a little real devnet SOL).
 *
 *   pnpm devnet:check
 *
 * Funds the player (PLAYER_KEYPAIR) with exactly 2 x (stake + position rent) from FUNDER_KEYPAIR
 * if it is short, starts the service, opens a sponsored UP and a sponsored RANGE bet, then
 * waits for the keeper to settle both. Prints explorer links and the player's balance delta,
 * which must be -stakes + payouts (zero fees).
 *
 * Env: RPC_URL (devnet), FEE_PAYER_KEYPAIR, PLAYER_KEYPAIR (default /home/box/solgo-keys/player.json),
 *      FUNDER_KEYPAIR (default FEE_PAYER_KEYPAIR), STAKE_LAMPORTS (default 5_000_000 = 5 PLAY), DURATION_SECS (default 30)
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  partiallySignTransactionMessageWithSigners,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from '@solana/kit'
import { findPositionPda, getOpenPositionInstructionAsync } from '../src/solgo'
import { readPriceUpdate } from '../src/pyth'
import { rpc } from '../src/rpc'
import { sendIxs } from '../src/send'
import { rangeBounds, rangeMultiplier, UPDOWN_MULTIPLIER, upDownStrike } from '../../../app/src/features/solgo/data-access/pricing'
import { getTransferSolInstruction } from '../../../app/anchor/scripts/system-transfer'

const env = process.env
const FEE_PAYER = env.FEE_PAYER_KEYPAIR ?? '/home/box/solgo-keys/relayer.json'
const PLAYER = env.PLAYER_KEYPAIR ?? '/home/box/solgo-keys/player.json'
const FUNDER = env.FUNDER_KEYPAIR ?? FEE_PAYER
const STAKE = BigInt(env.STAKE_LAMPORTS ?? 5_000_000)
const DURATION = BigInt(env.DURATION_SECS ?? 30)
const PORT = 8789
// RELAYER_URL=https://… tests an already-running relayer + keeper (e.g. through the public tunnel); otherwise one is spawned.
const EXTERNAL = process.env.RELAYER_URL?.replace(/\/$/, '')
const RELAYER = EXTERNAL ?? `http://127.0.0.1:${PORT}`
const FEED = address('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE')
const tx = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`
const sol = (l: bigint) => `${(Number(l) / 1e9).toFixed(9)} SOL`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const load = async (p: string) => createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(p, 'utf8'))))
const balance = async (a: Address) => (await rpc.getBalance(a, { commitment: 'confirmed' }).send()).value

async function main() {
  const relayer = await load(FEE_PAYER)
  const player = await load(PLAYER)
  const funder = await load(FUNDER)
  const rent = await rpc.getMinimumBalanceForRentExemption(8n + 173n).send()
  const need = 2n * (STAKE + rent)
  const have = await balance(player.address)
  console.log(`relayer ${relayer.address} ${sol(await balance(relayer.address))}\nplayer  ${player.address} ${sol(have)}`)
  if (have < need) {
    const sig = await sendIxs(funder, [getTransferSolInstruction(funder, player.address, need - have)])
    console.log(`funded player +${sol(need - have)} (stakes + rent only): ${tx(sig)}`)
  }
  const svc = EXTERNAL
    ? null
    : spawn('npx', ['tsx', 'src/index.ts'], {
    cwd: resolve(__dirname, '..'),
    env: { ...env, PORT: String(PORT), FEE_PAYER_KEYPAIR: FEE_PAYER, KEEPER_INTERVAL_MS: '3000', MIN_FEE_PAYER_LAMPORTS: '50000000' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const svcLog: string[] = []
  svc?.stdout.on('data', (d) => svcLog.push(String(d)))
  svc?.stderr.on('data', (d) => svcLog.push(String(d)))
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${RELAYER}/v1/config`)).ok) break
    } catch {}
    await sleep(500)
  }
  const p0 = await balance(player.address)
  const price = (await readPriceUpdate(rpc, FEED))!
  const base = BigInt(Date.now())
  async function open(label: string, ix: Instruction) {
    const { value: bh } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
    const msg = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(relayer.address, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
      (m) => appendTransactionMessageInstructions([ix], m),
    )
    const b64 = getBase64EncodedWireTransaction(await partiallySignTransactionMessageWithSigners(msg))
    const r = await fetch(`${RELAYER}/v1/sponsor`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ transaction: b64 }) })
    const body = (await r.json()) as { signature?: string; error?: string }
    console.log(`${r.status === 200 ? 'OK  ' : 'FAIL'} sponsored ${label}: ${body.signature ? tx(body.signature) : JSON.stringify(body)}`)
    if (r.status !== 200) throw new Error('sponsor failed')
  }
  await open(`UP ${DURATION}s`, await getOpenPositionInstructionAsync({
    user: player, priceUpdate: FEED, assetIndex: 0, mode: 0, direction: 0, strike: upDownStrike(price.price, 0),
    lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER, durationSecs: DURATION, stake: STAKE, nonce: base,
  }))
  await open(`RANGE ±0.25% ${DURATION}s`, await getOpenPositionInstructionAsync({
    user: player, priceUpdate: FEED, assetIndex: 0, mode: 1, direction: 0, strike: 0n, ...rangeBounds(price.price, 25),
    multiplier: BigInt(rangeMultiplier(25, Number(DURATION))), durationSecs: DURATION, stake: STAKE, nonce: base + 1n,
  }))
  const pAfter = await balance(player.address)
  console.log(`player after opens: ${sol(p0)} -> ${sol(pAfter)} (paid ${sol(p0 - pAfter)}; 2 x (stake + rent) = ${sol(2n * (STAKE + rent))})`)
  const positions = [(await findPositionPda({ user: player.address, nonce: base }))[0], (await findPositionPda({ user: player.address, nonce: base + 1n }))[0]]
  const t0 = Date.now()
  const done = new Map<string, string>()
  let payouts = 0n
  while (done.size < 2 && Date.now() - t0 < 300_000) {
    await sleep(4000)
    const h = (await (await fetch(`${RELAYER}/v1/history?user=${player.address}`)).json()) as {
      entries: { position: string; status: string; payout?: string; settleSig?: string }[]
    }
    for (const e of h.entries)
      if (positions.includes(e.position as Address) && ['WON', 'LOST', 'REFUNDED'].includes(e.status) && !done.has(e.position)) {
        done.set(e.position, e.status)
        payouts += BigInt(e.payout ?? 0)
        console.log(`keeper settled ${e.position}: ${e.status} payout ${sol(BigInt(e.payout ?? 0))} ${e.settleSig ? tx(e.settleSig) : ''}`)
      }
  }
  const pEnd = await balance(player.address)
  console.log(`settled ${done.size}/2 within ${Math.round((Date.now() - t0) / 1000)}s of the last open`)
  console.log(`player ${sol(p0)} -> ${sol(pEnd)}; expected ${sol(p0 - 2n * STAKE + payouts)} (zero fees: ${pEnd === p0 - 2n * STAKE + payouts})`)
  console.log(`relayer now ${sol(await balance(relayer.address))}`)
  svc?.kill('SIGTERM')
  console.log('--- service log tail ---\n' + svcLog.join('').split('\n').slice(-12).join('\n'))
  process.exit(done.size === 2 ? 0 : 1)
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
