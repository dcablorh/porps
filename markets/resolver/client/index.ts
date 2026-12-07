/**
 * Porps resolver client for the keeper / web app.
 *
 *   import { createMarket, resolveMarket } from '../resolver/client'
 *   await seedFeeds(conn, admin)                      // once: SOL, BTC, ETH, BNB, XRP
 *   const { pmMarket } = await createMarket(conn, admin, { asset: 'BTC', horizonSecs: 900, liquidityUsdc: 100 })
 *   ...after end_ts...
 *   const { signature, audit } = await resolveMarket(conn, anyKeypair, pmMarket)
 *
 * resolveMarket is permissionless: any funded keypair can settle (it pays ~0.0025 SOL audit rent).
 */
import {
  ComputeBudgetProgram, Connection, Keypair, PublicKey, sendAndConfirmTransaction, Transaction, TransactionInstruction,
} from '@solana/web3.js'
import * as L from './layout'
export * from './layout'

const assertDevnet = (conn: Connection) => {
  if (/mainnet/i.test(conn.rpcEndpoint)) throw new Error('porps resolver client is devnet only')
}
const cu = (units: number) => ComputeBudgetProgram.setComputeUnitLimit({ units })
const nowSecs = () => Math.floor(Date.now() / 1000)
const randomU48 = () => BigInt(Math.floor(Math.random() * 2 ** 48))

async function send(conn: Connection, payer: Keypair, ixs: TransactionInstruction[], signers: Keypair[] = []) {
  return sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [payer, ...signers], { commitment: 'confirmed' })
}

export async function fetchConfig(conn: Connection) {
  const a = await conn.getAccountInfo(L.configPda(), 'confirmed')
  return a ? L.decodeConfig(a.data) : null
}
export async function fetchPorpsMarket(conn: Connection, pmMarket: PublicKey) {
  const a = await conn.getAccountInfo(L.porpsMarketPda(pmMarket), 'confirmed')
  return a ? L.decodePorpsMarket(a.data) : null
}
export async function fetchAudit(conn: Connection, pmMarket: PublicKey) {
  const a = await conn.getAccountInfo(L.auditPda(pmMarket), 'confirmed')
  return a ? L.decodeAudit(a.data) : null
}
export async function readPushFeed(conn: Connection, feedId: string = L.SOL_USD_FEED_ID) {
  const acct = L.pushFeedAccount(feedId)
  const a = await conn.getAccountInfo(acct, 'confirmed')
  if (!a) throw new Error(`Pyth push feed ${acct.toBase58()} not found for ${feedId}`)
  return { print: L.decodePriceUpdateV2(a.data), owner: a.owner, account: acct }
}

/** All allowlisted feeds (FeedConfig PDAs) of the resolver. */
export async function listFeeds(conn: Connection) {
  const accs = await conn.getProgramAccounts(L.RESOLVER_PROGRAM_ID, {
    commitment: 'confirmed',
    filters: [{ memcmp: { offset: 0, bytes: bs58encode(L.accDisc('FeedConfig')) } }],
  })
  return accs.map((a) => ({ pda: a.pubkey, ...L.decodeFeedConfig(a.account.data) }))
}
function bs58encode(b: Buffer) {
  // tiny base58 encoder (avoids a dependency); fine for an 8-byte discriminator
  const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  let n = BigInt('0x' + b.toString('hex')); let out = ''
  while (n > 0n) { out = A[Number(n % 58n)] + out; n /= 58n }
  for (const byte of b) { if (byte === 0) out = '1' + out; else break }
  return out
}

/** Admin: allowlist feeds (default: SOL, BTC, ETH, BNB, XRP). Idempotent (add_feed is init_if_needed). */
export async function seedFeeds(conn: Connection, admin: Keypair, assets: L.Asset[] = ['SOL', 'BTC', 'ETH', 'BNB', 'XRP']) {
  assertDevnet(conn)
  return send(conn, admin, assets.map((a) => L.addFeedIx(admin.publicKey, L.FEEDS[a])))
}
export async function removeFeed(conn: Connection, admin: Keypair, assetOrFeedId: string) {
  assertDevnet(conn)
  return send(conn, admin, [L.removeFeedIx(admin.publicKey, L.feedByIdOrAsset(assetOrFeedId).feedId)])
}
/** Admin: change limits and/or hand admin to another key (e.g. the keeper wallet). */
export async function updateConfig(conn: Connection, admin: Keypair, newAdmin?: PublicKey, params?: L.ConfigParams) {
  assertDevnet(conn)
  const cur = await fetchConfig(conn)
  if (!cur) throw new Error('not initialized')
  const p = params ?? { maxOpenAgeSecs: cur.maxOpenAgeSecs, maxSettleDelaySecs: cur.maxSettleDelaySecs, minDurationSecs: cur.minDurationSecs }
  return send(conn, admin, [L.updateConfigIx(admin.publicKey, p, newAdmin)])
}

/** One-time setup by the admin. */
export async function initialize(conn: Connection, admin: Keypair, params: L.ConfigParams = L.DEFAULT_PARAMS) {
  assertDevnet(conn)
  return send(conn, admin, [L.initializeIx(admin.publicKey, params)])
}

export interface CreateOpts {
  /** 'SOL' | 'BTC' | 'ETH' | 'BNB' | 'XRP', or pass feedId. Defaults to SOL. */
  asset?: L.Asset
  /** Hex Pyth feed id; must be allowlisted on-chain. */
  feedId?: string
  horizonSecs: number
  /** Defaults to now + horizonSecs. Must be > now + 300. */
  endTs?: number
  marketId?: bigint
  name?: string
  initialPriceBps?: number
  /** Seed liquidity from the admin's own mUSDC ATA (LP position belongs to admin). */
  liquidityUsdc?: number
  authorityTopupTo?: bigint
}

/** Admin creates a market whose pm-AMM authority is the resolver PDA; strike = current price of the chosen feed. */
export async function createMarket(conn: Connection, admin: Keypair, o: CreateOpts) {
  assertDevnet(conn)
  const feedId = (o.feedId ?? L.FEEDS[o.asset ?? 'SOL'].feedId).replace(/^0x/, '').toLowerCase()
  const sym = Object.values(L.FEEDS).find((f) => f.feedId === feedId)?.asset ?? feedId.slice(0, 6)
  const { print, account } = await readPushFeed(conn, feedId)
  const marketId = o.marketId ?? randomU48()
  const endTs = o.endTs ?? nowSecs() + o.horizonSecs
  const strike = Number(print.price) * 10 ** print.exponent
  const label = o.horizonSecs >= 3600 ? `${o.horizonSecs / 3600}h` : `${Math.round(o.horizonSecs / 60)}m`
  const dp = strike >= 1000 ? 0 : strike >= 10 ? 2 : 4
  const name = o.name ?? `${sym} above $${strike.toFixed(dp)} @ ${new Date(endTs * 1000).toISOString().slice(11, 16)}Z (${label})`
  const ixs = [cu(400_000), L.createMarketIx({ admin: admin.publicKey, marketId, endTs, horizonSecs: o.horizonSecs, name: name.slice(0, 64), feedId, priceUpdate: account, initialPriceBps: o.initialPriceBps, authorityTopupTo: o.authorityTopupTo })]
  const pmMarket = L.pmMarketPda(marketId)
  if (o.liquidityUsdc && o.liquidityUsdc > 0) ixs.push(L.pmDepositLiquidityIx(admin.publicKey, pmMarket, BigInt(Math.round(o.liquidityUsdc * 1e6))))
  const signature = await send(conn, admin, ixs)
  return { signature, pmMarket, marketId, endTs, feedId, asset: sym, strikePrice: print.price, strikeExpo: print.exponent, strikePublishTime: print.publishTime }
}

export interface ResolveResult {
  signature: string
  /** Signatures of the Hermes post transactions, when the push feed had no print in the settle window. */
  postSignatures: string[]
  priceSource: 'push-feed' | 'hermes-historical'
  audit: L.AuditAccount
}

/**
 * Settle a market. Uses the sponsored push feed if its current print is inside
 * [end_ts, end_ts + maxSettleDelay]; otherwise fetches the Hermes update published at/after
 * end_ts and posts it (fully verified) via the Pyth receiver, then resolves against it.
 * Throws `NotExpired` before end_ts (no tx sent).
 */
export async function resolveMarket(conn: Connection, wallet: Keypair, pmMarket: PublicKey, opts: { hermesUrl?: string } = {}): Promise<ResolveResult> {
  assertDevnet(conn)
  const [cfg, m] = await Promise.all([fetchConfig(conn), fetchPorpsMarket(conn, pmMarket)])
  if (!cfg) throw new Error('porps resolver not initialized')
  if (!m) throw new Error(`not a porps market: ${pmMarket.toBase58()}`)
  if (m.resolved) {
    const audit = await fetchAudit(conn, pmMarket)
    throw Object.assign(new Error('AlreadyResolved'), { audit })
  }
  if (nowSecs() < m.endTs) throw new Error(`NotExpired: ${m.endTs - nowSecs()}s left`)

  const { print, owner, account } = await readPushFeed(conn, m.feedId)
  const why = L.checkSettlePrint(print, cfg, m, owner)
  if (why === null) {
    const signature = await send(conn, wallet, [cu(200_000), L.resolveIx(wallet.publicKey, pmMarket, account)])
    return { signature, postSignatures: [], priceSource: 'push-feed', audit: (await fetchAudit(conn, pmMarket))! }
  }
  // Push feed not yet at end_ts: wait for it rather than posting.
  if (why === 'PriceBeforeExpiry' && nowSecs() - m.endTs < cfg.maxSettleDelaySecs - 30) {
    throw new Error('WaitForPrint: push feed has no print at/after end_ts yet; retry shortly')
  }
  return resolveWithHermes(conn, wallet, pmMarket, m.endTs, m.feedId, opts.hermesUrl)
}

/** Post the first Hermes SOL/USD update at/after end_ts and resolve against it in the same builder. */
export async function resolveWithHermes(conn: Connection, wallet: Keypair, pmMarket: PublicKey, endTs: number, feedId: string, hermesUrl = process.env.PYTH_HERMES_URL): Promise<ResolveResult> {
  // Public hermes.pyth.network answers 401 without an API key (since Aug 2026). Set PYTH_API_KEY
  // (Bearer token from https://app.pyth.com) or point PYTH_HERMES_URL at a keyed Hermes endpoint.
  if (!hermesUrl) throw new Error('MissedSettleWindow: push feed has no print in [end_ts, end_ts+maxSettleDelay] and PYTH_HERMES_URL is not set')
  const { HermesClient } = await import('@pythnetwork/hermes-client')
  const { PythSolanaReceiver } = await import('@pythnetwork/pyth-solana-receiver')
  const key = process.env.PYTH_API_KEY
  const hermes = new HermesClient(hermesUrl, key ? { accessToken: key } : {})
  const upd = await hermes.getPriceUpdatesAtTimestamp(endTs, [feedId], { encoding: 'base64' })
  const pt = upd.parsed?.[0]?.price?.publish_time
  if (pt === undefined || pt < endTs) throw new Error(`Hermes returned no print at/after ${endTs}`)
  const anchorWallet = {
    publicKey: wallet.publicKey,
    payer: wallet,
    signTransaction: async <T extends Transaction | import('@solana/web3.js').VersionedTransaction>(tx: T) => {
      if ('version' in tx) (tx as any).sign([wallet]); else (tx as Transaction).partialSign(wallet)
      return tx
    },
    signAllTransactions: async <T extends Transaction | import('@solana/web3.js').VersionedTransaction>(txs: T[]) => {
      for (const tx of txs) { if ('version' in tx) (tx as any).sign([wallet]); else (tx as Transaction).partialSign(wallet) }
      return txs
    },
  }
  const receiver = new PythSolanaReceiver({ connection: conn, wallet: anchorWallet as any })
  const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true })
  await builder.addPostPriceUpdates(upd.binary.data)
  await builder.addPriceConsumerInstructions(async (getPriceUpdateAccount: (id: string) => PublicKey) => [
    { instruction: L.resolveIx(wallet.publicKey, pmMarket, getPriceUpdateAccount('0x' + feedId)), signers: [] },
  ])
  const txs = await builder.buildVersionedTransactions({ computeUnitPriceMicroLamports: 50_000, tightComputeBudget: false })
  const sigs = await receiver.provider.sendAll(txs, { skipPreflight: false, commitment: 'confirmed' })
  const audit = await fetchAudit(conn, pmMarket)
  if (!audit) throw new Error(`resolve did not land; sigs=${sigs.join(',')}`)
  return { signature: sigs[sigs.length - 1], postSignatures: sigs.slice(0, -1), priceSource: 'hermes-historical', audit }
}
