/**
 * LiteSVM tests: real pm-AMM + Metaplex binaries (dumped from devnet by scripts/fetch-fixtures.sh)
 * and the locally built porps_resolver.so. Pyth PriceUpdateV2 accounts are faked with the receiver as owner.
 */
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'fs'
import path from 'path'
import { Keypair, PublicKey, Transaction, TransactionInstruction, LAMPORTS_PER_SOL, ComputeBudgetProgram } from '@solana/web3.js'
import { LiteSVM, FailedTransactionMetadata, Clock } from 'litesvm'
import * as L from '../client/layout'

const ROOT = path.join(__dirname, '..')
const FIX = path.join(ROOT, 'tests/fixtures')
const SO = [
  path.join(ROOT, 'target/test/porps_resolver.so'),
  path.join(ROOT, 'target/sbpf-solana-solana/release/porps_resolver.so'),
].find((p) => existsSync(p)) || path.join(ROOT, 'target/deploy/porps_resolver.so')

let svm: LiteSVM
const admin = Keypair.generate()
const stranger = Keypair.generate()
const T0 = 1_796_460_000n
const STRIKE = 5_744_459_294n // $57.44, expo -8
const EXPO = -8

function setNow(ts: bigint) {
  const c = svm.getClock()
  svm.setClock(new Clock(c.slot + 10n, c.epochStartTimestamp, c.epoch, c.leaderScheduleEpoch, ts))
  svm.warpToSlot(c.slot + 10n)
}

function send(ixs: TransactionInstruction[], signers: Keypair[]) {
  svm.expireBlockhash()
  const tx = new Transaction()
  tx.recentBlockhash = svm.latestBlockhash()
  tx.feePayer = signers[0].publicKey
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ...ixs)
  tx.sign(...signers)
  return svm.sendTransaction(tx)
}
function ok(r: ReturnType<typeof send>) {
  if (r instanceof FailedTransactionMetadata) assert.fail(`tx failed: ${r.toString()}\n${r.meta().logs().join('\n')}`)
  return r
}
function fails(r: ReturnType<typeof send>, needle: string) {
  assert.ok(r instanceof FailedTransactionMetadata, `expected failure ${needle}`)
  const logs = (r as FailedTransactionMetadata).meta().logs().join('\n')
  assert.match(logs, new RegExp(needle), logs)
}

function pythAccount(p: { price?: bigint; conf?: bigint; publishTime: bigint; feedId?: string; fullyVerified?: boolean; owner?: PublicKey }) {
  const key = Keypair.generate().publicKey
  const data = L.encodePriceUpdateV2({
    feedId: p.feedId ?? L.SOL_USD_FEED_ID,
    price: p.price ?? STRIKE,
    conf: p.conf ?? 2_000_000n,
    exponent: EXPO,
    publishTime: Number(p.publishTime),
    fullyVerified: p.fullyVerified,
  })
  svm.setAccount(key, { lamports: 10_000_000, data, owner: p.owner ?? L.PYTH_RECEIVER_ID, executable: false })
  return key
}

let nextId = 1000n
function createMarket(durationSecs = 900n, strike = STRIKE, asset: L.Asset = 'SOL') {
  const marketId = nextId++
  const now = svm.getClock().unixTimestamp
  const feedId = L.FEEDS[asset].feedId
  const priceUpdate = pythAccount({ price: strike, publishTime: now - 10n, feedId })
  const ix = L.createMarketIx({ admin: admin.publicKey, marketId, endTs: Number(now + durationSecs), horizonSecs: Number(durationSecs), name: `${asset} ${marketId}`, feedId, priceUpdate })
  const r = send([ix], [admin])
  return { r, pm: L.pmMarketPda(marketId), endTs: now + durationSecs }
}
const pmAccount = (pm: PublicKey) => Buffer.from(svm.getAccount(pm)!.data)
const PM_RESOLVED = 312
const PM_WINNING = 313 // pm-AMM winning_side: 0 unresolved, 1 YES, 2 NO

before(() => {
  for (const f of ['pm_amm.so', 'mpl_token_metadata.so', 'musdc_mint.json']) {
    if (!existsSync(path.join(FIX, f))) throw new Error(`missing tests/fixtures/${f}; run scripts/fetch-fixtures.sh`)
  }
  if (!existsSync(SO)) throw new Error('missing SBPFv0 porps_resolver.so; run npm run build:test (LiteSVM cannot load the SBPFv3 deploy artifact)')
  svm = new LiteSVM()
  svm.addProgramFromFile(L.RESOLVER_PROGRAM_ID, SO)
  svm.addProgramFromFile(L.PM_AMM_PROGRAM_ID, path.join(FIX, 'pm_amm.so'))
  svm.addProgramFromFile(L.METADATA_PROGRAM_ID, path.join(FIX, 'mpl_token_metadata.so'))
  const mint = JSON.parse(readFileSync(path.join(FIX, 'musdc_mint.json'), 'utf8')).account
  svm.setAccount(L.MUSDC_MINT, { lamports: mint.lamports, data: Buffer.from(mint.data[0], 'base64'), owner: L.TOKEN_PROGRAM_ID, executable: false })
  svm.airdrop(admin.publicKey, BigInt(100 * LAMPORTS_PER_SOL))
  svm.airdrop(stranger.publicKey, BigInt(10 * LAMPORTS_PER_SOL))
  setNow(T0)
  ok(send([L.initializeIx(admin.publicKey)], [admin]))
  // allowlist SOL, BTC, ETH (BNB/XRP are added in the add/remove test)
  ok(send((['SOL', 'BTC', 'ETH'] as L.Asset[]).map((a) => L.addFeedIx(admin.publicKey, L.FEEDS[a])), [admin]))
})

test('initialize stores config', () => {
  const c = L.decodeConfig(Buffer.from(svm.getAccount(L.configPda())!.data))
  assert.ok(c.admin.equals(admin.publicKey))
  assert.equal(c.minDurationSecs, 300)
  assert.equal(c.maxSettleDelaySecs, 120)
  const f = L.decodeFeedConfig(Buffer.from(svm.getAccount(L.feedPda(L.FEEDS.BTC.feedId))!.data))
  assert.equal(f.symbol, 'BTC/USD')
  assert.equal(f.maxConfBps, 50)
  assert.ok(f.priceAccount.equals(L.pushFeedAccount(L.FEEDS.BTC.feedId)))
})

test('create_market makes the PDA the pm-AMM authority and takes the strike from Pyth', () => {
  const { r, pm, endTs } = createMarket()
  ok(r)
  const d = pmAccount(pm)
  assert.ok(new PublicKey(d.subarray(8, 40)).equals(L.authorityPda()), 'pm-AMM market.authority = resolver PDA')
  const m = L.decodePorpsMarket(Buffer.from(svm.getAccount(L.porpsMarketPda(pm))!.data))
  assert.equal(m.strikePrice, STRIKE)
  assert.equal(m.strikeExpo, EXPO)
  assert.equal(m.feedId, L.SOL_USD_FEED_ID)
  assert.equal(m.maxConfBps, 50)
  assert.equal(BigInt(m.endTs), endTs)
  assert.ok(svm.getAccount(L.ata(L.authorityPda(), L.MUSDC_MINT)), 'creator-fee ATA created')
})

test('create_market rejects a stale strike print and too-short duration', () => {
  const now = svm.getClock().unixTimestamp
  const stale = pythAccount({ publishTime: now - 500n })
  fails(send([L.createMarketIx({ admin: admin.publicKey, marketId: nextId++, endTs: Number(now + 900n), horizonSecs: 900, name: 'x', feedId: L.SOL_USD_FEED_ID, priceUpdate: stale })], [admin]), 'PriceStale')
  const fresh = pythAccount({ publishTime: now })
  fails(send([L.createMarketIx({ admin: admin.publicKey, marketId: nextId++, endTs: Number(now + 200n), horizonSecs: 200, name: 'x', feedId: L.SOL_USD_FEED_ID, priceUpdate: fresh })], [admin]), 'DurationTooShort')
})

test('create_market is admin-only', () => {
  const now = svm.getClock().unixTimestamp
  const fresh = pythAccount({ publishTime: now })
  fails(send([L.createMarketIx({ admin: stranger.publicKey, marketId: nextId++, endTs: Number(now + 900n), horizonSecs: 900, name: 'x', feedId: L.SOL_USD_FEED_ID, priceUpdate: fresh })], [stranger]), 'ConstraintHasOne|has one|2001')
})

test('resolve rejections: early, before-expiry print, stale print, wide confidence, wrong feed, wrong owner, partial verification', () => {
  const { r, pm, endTs } = createMarket(600n)
  ok(r)
  const res = (pu: PublicKey) => send([L.resolveIx(stranger.publicKey, pm, pu)], [stranger])

  // early: clock before end_ts, even with a print stamped after end
  fails(res(pythAccount({ publishTime: endTs + 5n })), 'NotExpired')

  setNow(endTs + 30n)
  fails(res(pythAccount({ publishTime: endTs - 1n })), 'PriceBeforeExpiry')
  fails(res(pythAccount({ publishTime: endTs + 121n })), 'PriceOutsideSettleWindow')
  fails(res(pythAccount({ publishTime: endTs + 5n, conf: STRIKE / 100n })), 'ConfidenceTooWide') // 1% > 0.5% cap
  fails(res(pythAccount({ publishTime: endTs + 5n, feedId: 'ff'.repeat(32) })), 'WrongFeed')
  fails(res(pythAccount({ publishTime: endTs + 5n, owner: Keypair.generate().publicKey })), 'BadPriceOwner')
  fails(res(pythAccount({ publishTime: endTs + 5n, fullyVerified: false })), 'PriceNotFullyVerified')

  // still unresolved
  assert.equal(pmAccount(pm)[PM_RESOLVED], 0)
})

test('admin cannot bypass the oracle: direct pm-AMM resolve_market by admin is Unauthorized', () => {
  const { r, pm, endTs } = createMarket(600n)
  ok(r)
  setNow(endTs + 10n)
  const ix = new TransactionInstruction({
    programId: L.PM_AMM_PROGRAM_ID,
    keys: [{ pubkey: admin.publicKey, isSigner: true, isWritable: false }, { pubkey: pm, isSigner: false, isWritable: true }],
    data: Buffer.concat([Buffer.from([155, 23, 80, 173, 46, 74, 23, 239]), Buffer.from([0])]),
  })
  fails(send([ix], [admin]), 'Unauthorized|6008|0x1778')
})

test('UP outcome: settle >= strike resolves YES permissionlessly and writes the audit PDA', () => {
  const { r, pm, endTs } = createMarket(600n)
  ok(r)
  setNow(endTs + 20n)
  const pu = pythAccount({ publishTime: endTs + 3n, price: STRIKE }) // tie -> UP
  ok(send([L.resolveIx(stranger.publicKey, pm, pu)], [stranger]))
  const d = pmAccount(pm)
  assert.equal(d[PM_RESOLVED], 1)
  assert.equal(d[PM_WINNING], 1)
  const a = L.decodeAudit(Buffer.from(svm.getAccount(L.auditPda(pm))!.data))
  assert.equal(a.outcome, 'up')
  assert.equal(a.price, STRIKE)
  assert.equal(a.publishTime, Number(endTs + 3n))
  assert.equal(a.feedId, L.SOL_USD_FEED_ID)
  assert.ok(a.resolver.equals(stranger.publicKey))
  assert.ok(a.priceUpdate.equals(pu))
  assert.ok(a.resolvedSlot > 0n)
  assert.ok(L.decodePorpsMarket(Buffer.from(svm.getAccount(L.porpsMarketPda(pm))!.data)).resolved)
  // cannot resolve twice
  fails(send([L.resolveIx(stranger.publicKey, pm, pythAccount({ publishTime: endTs + 4n }))], [stranger]), 'already in use|AlreadyResolved|invalid instruction data') // audit PDA already exists
})

test('DOWN outcome: settle < strike resolves NO', () => {
  const { r, pm, endTs } = createMarket(301n)
  ok(r)
  setNow(endTs + 60n)
  ok(send([L.resolveIx(admin.publicKey, pm, pythAccount({ publishTime: endTs + 40n, price: STRIKE - 1n }))], [admin]))
  const d = pmAccount(pm)
  assert.equal(d[PM_RESOLVED], 1)
  assert.equal(d[PM_WINNING], 2)
  assert.equal(L.decodeAudit(Buffer.from(svm.getAccount(L.auditPda(pm))!.data)).outcome, 'down')
})

test('off-chain checkSettlePrint mirrors the program', () => {
  const cfg = L.DEFAULT_PARAMS
  const base = { feedId: L.SOL_USD_FEED_ID, price: STRIKE, conf: 1000n, exponent: EXPO, publishTime: 1000, fullyVerified: true }
  const mk = { endTs: 1000, feedId: L.SOL_USD_FEED_ID, maxConfBps: 50 }
  assert.equal(L.checkSettlePrint(base, cfg, mk), null)
  assert.equal(L.checkSettlePrint({ ...base, publishTime: 999 }, cfg, mk), 'PriceBeforeExpiry')
  assert.equal(L.checkSettlePrint({ ...base, publishTime: 1121 }, cfg, mk), 'PriceOutsideSettleWindow')
  assert.equal(L.checkSettlePrint({ ...base, conf: STRIKE }, cfg, mk), 'ConfidenceTooWide')
  assert.equal(L.checkSettlePrint({ ...base, feedId: '00'.repeat(32) }, cfg, mk), 'WrongFeed')
})

// ---------------- multi-asset ----------------

const BTC_STRIKE = 4_497_581_705_367n // $44,975.82 @ -8
const ETH_STRIKE = 140_710_931_450n // $1,407.11 @ -8

test('cross-feed: a BTC market rejects ETH and SOL price updates at resolve', () => {
  const { r, pm, endTs } = createMarket(600n, BTC_STRIKE, 'BTC')
  ok(r)
  assert.equal(L.decodePorpsMarket(Buffer.from(svm.getAccount(L.porpsMarketPda(pm))!.data)).feedId, L.FEEDS.BTC.feedId)
  setNow(endTs + 20n)
  const res = (feedId: string, price: bigint) => send([L.resolveIx(stranger.publicKey, pm, pythAccount({ publishTime: endTs + 5n, feedId, price }))], [stranger])
  fails(res(L.FEEDS.ETH.feedId, BTC_STRIKE), 'WrongFeed')
  fails(res(L.FEEDS.SOL.feedId, BTC_STRIKE), 'WrongFeed')
  assert.equal(pmAccount(pm)[PM_RESOLVED], 0)
  ok(res(L.FEEDS.BTC.feedId, BTC_STRIKE + 1n))
  assert.equal(pmAccount(pm)[PM_WINNING], 1)
})

test('create rejects a non-allowlisted feed, and a price update from a different feed than requested', () => {
  const now = svm.getClock().unixTimestamp
  const xrp = L.FEEDS.XRP.feedId // not allowlisted in before()
  const pu = pythAccount({ publishTime: now - 5n, feedId: xrp, price: 136_042_702n })
  fails(send([L.createMarketIx({ admin: admin.publicKey, marketId: nextId++, endTs: Number(now + 900n), horizonSecs: 900, name: 'xrp', feedId: xrp, priceUpdate: pu })], [admin]), 'AccountNotInitialized|3012')
  // allowlisted BTC feed but an ETH price account
  const eth = pythAccount({ publishTime: now - 5n, feedId: L.FEEDS.ETH.feedId, price: ETH_STRIKE })
  fails(send([L.createMarketIx({ admin: admin.publicKey, marketId: nextId++, endTs: Number(now + 900n), horizonSecs: 900, name: 'btc', feedId: L.FEEDS.BTC.feedId, priceUpdate: eth })], [admin]), 'WrongFeed')
})

test('add_feed and remove_feed are admin-only; removed feeds cannot open markets but existing markets still resolve', () => {
  const bnb = L.FEEDS.BNB
  fails(send([L.addFeedIx(stranger.publicKey, bnb)], [stranger]), 'ConstraintHasOne|2001')
  ok(send([L.addFeedIx(admin.publicKey, bnb)], [admin]))
  assert.equal(L.decodeFeedConfig(Buffer.from(svm.getAccount(L.feedPda(bnb.feedId))!.data)).symbol, 'BNB/USD')
  // open a BNB market, then remove the feed
  const { r, pm, endTs } = createMarket(400n, 73_929_267_744n, 'BNB')
  ok(r)
  fails(send([L.removeFeedIx(stranger.publicKey, bnb.feedId)], [stranger]), 'ConstraintHasOne|2001')
  ok(send([L.removeFeedIx(admin.publicKey, bnb.feedId)], [admin]))
  assert.equal(svm.getAccount(L.feedPda(bnb.feedId))?.lamports ?? 0, 0)
  const now = svm.getClock().unixTimestamp
  const pu = pythAccount({ publishTime: now - 5n, feedId: bnb.feedId })
  fails(send([L.createMarketIx({ admin: admin.publicKey, marketId: nextId++, endTs: Number(now + 900n), horizonSecs: 900, name: 'bnb', feedId: bnb.feedId, priceUpdate: pu })], [admin]), 'AccountNotInitialized|3012')
  setNow(endTs + 10n)
  ok(send([L.resolveIx(stranger.publicKey, pm, pythAccount({ publishTime: endTs + 2n, feedId: bnb.feedId, price: 73_929_267_744n - 1n }))], [stranger]))
  assert.equal(pmAccount(pm)[PM_WINNING], 2)
})

test('multi-asset happy path: SOL, BTC and ETH markets open and settle on their own feeds', () => {
  const sol = createMarket(500n, STRIKE, 'SOL')
  const btc = createMarket(500n, BTC_STRIKE, 'BTC')
  const eth = createMarket(500n, ETH_STRIKE, 'ETH')
  for (const x of [sol, btc, eth]) ok(x.r)
  setNow(sol.endTs + 15n)
  const settle = (m: typeof sol, feedId: string, price: bigint) =>
    ok(send([L.resolveIx(stranger.publicKey, m.pm, pythAccount({ publishTime: m.endTs + 3n, feedId, price }))], [stranger]))
  settle(sol, L.FEEDS.SOL.feedId, STRIKE + 100n) // UP
  settle(btc, L.FEEDS.BTC.feedId, BTC_STRIKE - 100n) // DOWN
  settle(eth, L.FEEDS.ETH.feedId, ETH_STRIKE) // tie -> UP
  const out = [sol, btc, eth].map((m) => L.decodeAudit(Buffer.from(svm.getAccount(L.auditPda(m.pm))!.data)))
  assert.deepEqual(out.map((a) => a.outcome), ['up', 'down', 'up'])
  assert.deepEqual(out.map((a) => a.feedId), [L.FEEDS.SOL.feedId, L.FEEDS.BTC.feedId, L.FEEDS.ETH.feedId])
  assert.deepEqual([sol, btc, eth].map((m) => pmAccount(m.pm)[PM_WINNING]), [1, 2, 1])
})
