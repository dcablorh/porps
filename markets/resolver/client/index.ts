/**
 * Porps resolver client for the keeper / web app.
 *
 *   import { createMarket, resolveMarket } from '../resolver/client'
 *   const { pmMarket } = await createMarket(conn, admin, { horizonSecs: 900, liquidityUsdc: 100 })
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
export async function readPushFeed(conn: Connection) {
  const a = await conn.getAccountInfo(L.PYTH_SOL_USD_ACCOUNT, 'confirmed')
  if (!a) throw new Error('Pyth SOL/USD push feed not found')
  return { print: L.decodePriceUpdateV2(a.data), owner: a.owner }
}

/** One-time setup by the admin. */
export async function initialize(conn: Connection, admin: Keypair, params: L.ConfigParams = L.DEFAULT_PARAMS) {
  assertDevnet(conn)
  return send(conn, admin, [L.initializeIx(admin.publicKey, params)])
}

export interface CreateOpts {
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

/** Admin creates a market whose pm-AMM authority is the resolver PDA; strike = current Pyth SOL/USD. */
export async function createMarket(conn: Connection, admin: Keypair, o: CreateOpts) {
  assertDevnet(conn)
  const { print } = await readPushFeed(conn)
  const marketId = o.marketId ?? randomU48()
  const endTs = o.endTs ?? nowSecs() + o.horizonSecs
  const strike = Number(print.price) * 10 ** print.exponent
  const label = o.horizonSecs >= 3600 ? `${o.horizonSecs / 3600}h` : `${Math.round(o.horizonSecs / 60)}m`
  const name = o.name ?? `SOL above $${strike.toFixed(2)} @ ${new Date(endTs * 1000).toISOString().slice(11, 16)}Z (${label})`
  const ixs = [cu(400_000), L.createMarketIx({ admin: admin.publicKey, marketId, endTs, horizonSecs: o.horizonSecs, name: name.slice(0, 64), initialPriceBps: o.initialPriceBps, authorityTopupTo: o.authorityTopupTo })]
  const pmMarket = L.pmMarketPda(marketId)
  if (o.liquidityUsdc && o.liquidityUsdc > 0) ixs.push(L.pmDepositLiquidityIx(admin.publicKey, pmMarket, BigInt(Math.round(o.liquidityUsdc * 1e6))))
  const signature = await send(conn, admin, ixs)
  return { signature, pmMarket, marketId, endTs, strikePrice: print.price, strikeExpo: print.exponent, strikePublishTime: print.publishTime }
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

  const { print, owner } = await readPushFeed(conn)
  const why = L.checkSettlePrint(print, cfg, m, owner)
  if (why === null) {
    const signature = await send(conn, wallet, [cu(200_000), L.resolveIx(wallet.publicKey, pmMarket, L.PYTH_SOL_USD_ACCOUNT)])
    return { signature, postSignatures: [], priceSource: 'push-feed', audit: (await fetchAudit(conn, pmMarket))! }
  }
  // Push feed not yet at end_ts: wait for it rather than posting.
  if (why === 'PriceBeforeExpiry' && nowSecs() - m.endTs < cfg.maxSettleDelaySecs - 30) {
    throw new Error('WaitForPrint: push feed has no print at/after end_ts yet; retry shortly')
  }
  return resolveWithHermes(conn, wallet, pmMarket, m.endTs, opts.hermesUrl)
}

/** Post the first Hermes SOL/USD update at/after end_ts and resolve against it in the same builder. */
export async function resolveWithHermes(conn: Connection, wallet: Keypair, pmMarket: PublicKey, endTs: number, hermesUrl = process.env.PYTH_HERMES_URL): Promise<ResolveResult> {
  // Public hermes.pyth.network now answers 401 without an API key; pass a keyed endpoint (e.g. Triton/QuickNode Hermes).
  if (!hermesUrl) throw new Error('MissedSettleWindow: push feed has no print in [end_ts, end_ts+maxSettleDelay] and PYTH_HERMES_URL is not set')
  const { HermesClient } = await import('@pythnetwork/hermes-client')
  const { PythSolanaReceiver } = await import('@pythnetwork/pyth-solana-receiver')
  const hermes = new HermesClient(hermesUrl, {})
  const upd = await hermes.getPriceUpdatesAtTimestamp(endTs, [L.SOL_USD_FEED_ID], { encoding: 'base64' })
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
    { instruction: L.resolveIx(wallet.publicKey, pmMarket, getPriceUpdateAccount('0x' + L.SOL_USD_FEED_ID)), signers: [] },
  ])
  const txs = await builder.buildVersionedTransactions({ computeUnitPriceMicroLamports: 50_000, tightComputeBudget: false })
  const sigs = await receiver.provider.sendAll(txs, { skipPreflight: false, commitment: 'confirmed' })
  const audit = await fetchAudit(conn, pmMarket)
  if (!audit) throw new Error(`resolve did not land; sigs=${sigs.join(',')}`)
  return { signature: sigs[sigs.length - 1], postSignatures: sigs.slice(0, -1), priceSource: 'hermes-historical', audit }
}
