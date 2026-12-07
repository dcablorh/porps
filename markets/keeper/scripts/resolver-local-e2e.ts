/**
 * Local end-to-end check of the keeper's porps_resolver path on solana-test-validator (spends no devnet SOL).
 * Loads the real pm-AMM and Metaplex binaries plus the locally built porps_resolver.so, a copy of the mUSDC mint
 * with a throwaway local mint authority, and two fake Pyth PriceUpdateV2 accounts (owner = Pyth receiver): the SOL
 * push account at its real address (strike print) and a second one published after expiry (settle print).
 *
 *   cd markets/resolver && cargo-build-sbf      # builds target/deploy/porps_resolver.so
 *   cd markets/keeper && npx tsx scripts/resolver-local-e2e.ts [out.json]
 *
 * Steps: initialize the resolver (keeper = admin), allowlist SOL, keeper.createMarket(viaResolver), a player buys
 * Up (creator half of the fee lands in the authority PDA's mUSDC account), the keeper settles through the
 * permissionless resolve, the Audit PDA is checked, the keeper recovers what is left.
 */
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, sendAndConfirmTransaction } from '@solana/web3.js'
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token'
import * as L from '../../resolver/client/layout'

const RPC = 'http://127.0.0.1:8899'
process.env.RPC_URL = RPC
const FIX = path.join(__dirname, '../../resolver/tests/fixtures')
const SO = path.join(__dirname, '../../resolver/target/deploy/porps_resolver.so')
const DIR = '/tmp/porps-tv'
const OUT = process.argv[2] || path.join(DIR, 'result.json')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const now = () => Math.floor(Date.now() / 1000)

function acctJson(pubkey: PublicKey, data: Buffer, owner: PublicKey, lamports = 10_000_000) {
  return { pubkey: pubkey.toBase58(), account: { lamports, data: [data.toString('base64'), 'base64'], owner: owner.toBase58(), executable: false, rentEpoch: 0, space: data.length } }
}

async function main() {
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true })
  const admin = Keypair.generate(), player = Keypair.generate()
  const T0 = now(), END = T0 + 420
  const STRIKE = 5_800_000_000n, SETTLE = 5_812_345_678n // $58.00 -> $58.12: Up wins

  const mint = JSON.parse(fs.readFileSync(path.join(FIX, 'musdc_mint.json'), 'utf8'))
  const md = Buffer.from(mint.account.data[0], 'base64')
  md.writeUInt32LE(1, 0); admin.publicKey.toBuffer().copy(md, 4)
  fs.writeFileSync(`${DIR}/mint.json`, JSON.stringify(acctJson(L.MUSDC_MINT, md, new PublicKey(mint.account.owner), mint.account.lamports)))
  const settleAcct = Keypair.generate().publicKey
  const pa = L.encodePriceUpdateV2({ feedId: L.SOL_USD_FEED_ID, price: STRIKE, conf: 2_000_000n, exponent: -8, publishTime: T0 })
  const pb = L.encodePriceUpdateV2({ feedId: L.SOL_USD_FEED_ID, price: SETTLE, conf: 2_000_000n, exponent: -8, publishTime: END + 3 })
  fs.writeFileSync(`${DIR}/pa.json`, JSON.stringify(acctJson(L.PYTH_SOL_USD_ACCOUNT, pa, L.PYTH_RECEIVER_ID)))
  fs.writeFileSync(`${DIR}/pb.json`, JSON.stringify(acctJson(settleAcct, pb, L.PYTH_RECEIVER_ID)))

  const tv = spawn('solana-test-validator', ['--reset', '--quiet', '--ledger', `${DIR}/ledger`,
    '--bpf-program', L.RESOLVER_PROGRAM_ID.toBase58(), SO,
    '--bpf-program', L.PM_AMM_PROGRAM_ID.toBase58(), path.join(FIX, 'pm_amm.so'),
    '--bpf-program', L.METADATA_PROGRAM_ID.toBase58(), path.join(FIX, 'mpl_token_metadata.so'),
    '--account', L.MUSDC_MINT.toBase58(), `${DIR}/mint.json`,
    '--account', L.PYTH_SOL_USD_ACCOUNT.toBase58(), `${DIR}/pa.json`,
    '--account', settleAcct.toBase58(), `${DIR}/pb.json`,
  ], { stdio: 'ignore' })
  const out: Record<string, unknown> = { ranAt: new Date().toISOString(), cluster: 'solana-test-validator (local)', admin: admin.publicKey.toBase58() }
  try {
    const conn = new Connection(RPC, 'confirmed')
    for (let i = 0; i < 60; i++) { try { await conn.getLatestBlockhash(); break } catch { await sleep(1000) } }
    for (const k of [admin, player]) await conn.confirmTransaction(await conn.requestAirdrop(k.publicKey, 50 * LAMPORTS_PER_SOL), 'confirmed')
    const { PROTOCOL_DAO, PmAmmClient } = await import('@pm-amm/sdk')
    const ata = (o: PublicKey) => getAssociatedTokenAddressSync(L.MUSDC_MINT, o, true)
    await sendAndConfirmTransaction(conn, new Transaction().add(
      ...[admin.publicKey, player.publicKey, PROTOCOL_DAO, L.authorityPda()].map((o) => createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, ata(o), o, L.MUSDC_MINT)),
      createMintToInstruction(L.MUSDC_MINT, ata(admin.publicKey), admin.publicKey, 10_000_000_000n),
      createMintToInstruction(L.MUSDC_MINT, ata(player.publicKey), admin.publicKey, 1_000_000_000n),
    ), [admin])
    await sendAndConfirmTransaction(conn, new Transaction().add(L.initializeIx(admin.publicKey, { maxOpenAgeSecs: 600, maxSettleDelaySecs: 600, minDurationSecs: 300 })), [admin])
    await sendAndConfirmTransaction(conn, new Transaction().add(L.addFeedIx(admin.publicKey, L.FEEDS.SOL)), [admin])

    // the keeper, unchanged (env set before import)
    const { Keeper } = await import('../src/keeper')
    const { ALL_ASSETS, ALL_COLLATERALS, MUSDC_MINT } = await import('../src/config')
    const { readPrints } = await import('../src/pyth')
    const { useResolverFor, RESOLVER_AUTHORITY } = await import('../src/resolver')
    const k = new Keeper(admin)
    const rs = await k.resolver()
    out.resolverStatus = rs.why
    if (!rs.ready) throw new Error(`resolver not ready: ${rs.why}`)
    const SOL = ALL_ASSETS.find((a) => a.symbol === 'SOL')!
    const pA = (await readPrints(k.conn, [SOL])).get('SOL')!
    const via = useResolverFor(rs, 'SOL', now() - pA.publishTime)
    out.useResolverFor = via
    const { market, sig: createSig } = await k.createMarket(SOL, { label: '15m', secs: 900 }, END, pA, { ...ALL_COLLATERALS[0], mint: MUSDC_MINT }, via)
    const pm = (await k.client.fetchMarket(market)) as unknown as { authority: PublicKey }
    out.create = { market: market.toBase58(), depositMemoSig: createSig, authority: pm.authority.toBase58(), authorityIsResolverPda: pm.authority.equals(RESOLVER_AUTHORITY) }
    const pmk = L.decodePorpsMarket((await conn.getAccountInfo(L.porpsMarketPda(market)))!.data)
    out.onchainStrike = `${pmk.strikePrice} x 10^${pmk.strikeExpo}`

    const { AnchorProvider, Wallet } = await import('@anchor-lang/core')
    const pc = PmAmmClient.fromProvider(new AnchorProvider(conn, new Wallet(player), { commitment: 'confirmed' }), L.PM_AMM_PROGRAM_ID, L.MUSDC_MINT)
    const bal = async () => Number((await conn.getTokenAccountBalance(ata(L.authorityPda()))).value.amount)
    const feeBefore = await bal()
    const swapSig = await pc.send.swap(market, 'usdcToYes', 10_000_000, 1)
    out.swap = { sig: swapSig, creatorFeeMicro: (await bal()) - feeBefore }

    while (now() < END + 4) await sleep(5000)
    SOL.account = settleAcct
    const pB = (await readPrints(k.conn, [SOL])).get('SOL')!
    await k.resolveViaResolver(market, (await k.client.fetchMarket(market))!, pB)
    const audit = L.decodeAudit((await conn.getAccountInfo(L.auditPda(market)))!.data)
    const after = (await k.client.fetchMarket(market)) as unknown as { resolved: boolean; winningSide: number }
    out.resolve = { sig: k.ledger.markets[market.toBase58()]?.resolve, auditPda: L.auditPda(market).toBase58(), audit: JSON.parse(JSON.stringify(audit, (_, v) => (typeof v === 'bigint' ? v.toString() : v instanceof PublicKey ? v.toBase58() : v))), endTs: END, pmResolved: after.resolved, pmWinningSide: after.winningSide }
    out.pass = pm.authority.equals(RESOLVER_AUTHORITY) && after.resolved && (out.swap as { creatorFeeMicro: number }).creatorFeeMicro > 0
  } finally {
    tv.kill('SIGINT')
    fs.writeFileSync(OUT, JSON.stringify(out, null, 2))
    console.log(JSON.stringify(out, null, 2))
  }
}
main().catch((e) => { console.error(e); process.exit(1) })
