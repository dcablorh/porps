/** Devnet smoke test: the tester wallet claims winnings on every resolved Porps market it holds a winning side in. */
import fs from 'fs'
import { Connection, Keypair } from '@solana/web3.js'
import { AnchorProvider, Wallet } from '@anchor-lang/core'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
import { PmAmmClient } from '@pm-amm/sdk'
import { MUSDC_MINT, PM_AMM_PROGRAM_ID, RPC_URL } from '../src/config'
import { Keeper, nameOf, parseName } from '../src/keeper'
import { loadKeypair } from '../src/node'

async function main() {
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(process.env.TESTER_KEYPAIR || '/home/box/porps-keys/tester.json', 'utf8'))))
  const conn = new Connection(RPC_URL, 'confirmed')
  const client = PmAmmClient.fromProvider(new AnchorProvider(conn, new Wallet(kp), { commitment: 'confirmed' }), PM_AMM_PROGRAM_ID, MUSDC_MINT)
  for (const { pda, m } of await new Keeper(loadKeypair()).ownMarkets()) {
    if (!parseName(nameOf(m)) || !m.resolved) continue
    const mint = m.winningSide === 1 ? client.yesMint(pda) : client.noMint(pda)
    const bal = await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, kp.publicKey)).catch(() => null)
    if (!bal || Number(bal.value.amount) === 0) continue
    const sig = await client.send.claimWinnings(pda)
    console.log(`claimed ${bal.value.uiAmountString} on "${nameOf(m)}" sig=${sig}`)
  }
}
main().catch((e) => { console.error(e); process.exit(1) })
