import { createHash } from 'crypto'
import { PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY, TransactionInstruction } from '@solana/web3.js'

export const RESOLVER_PROGRAM_ID = new PublicKey(process.env.PORPS_RESOLVER_PROGRAM_ID || '7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s')
export const PM_AMM_PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y')
export const PYTH_RECEIVER_ID = new PublicKey('rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ')
export const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
export const ATA_PROGRAM_ID = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
export const METADATA_PROGRAM_ID = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s')
/** Devnet mock USDC (6 dp). */
export const MUSDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ')
/** Pyth SOL/USD sponsored push feed (PriceUpdateV2, shard 0) and feed id. */
export const PYTH_SOL_USD_ACCOUNT = new PublicKey('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE')
export const SOL_USD_FEED_ID = 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d'

export const OUTCOME_UP = 0 // pm-AMM YES
export const OUTCOME_DOWN = 1 // pm-AMM NO

const disc = (ns: string, name: string) => createHash('sha256').update(`${ns}:${name}`).digest().subarray(0, 8)
export const ixDisc = (name: string) => disc('global', name)
export const accDisc = (name: string) => disc('account', name)

const u64 = (v: bigint | number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b }
const i64 = (v: bigint | number) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(v)); return b }
const u32 = (v: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b }
const u16 = (v: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(v); return b }
const str = (s: string) => { const d = Buffer.from(s, 'utf8'); return Buffer.concat([u32(d.length), d]) }

// ---------- PDAs ----------
const pda = (seeds: (Buffer | Uint8Array)[], program = RESOLVER_PROGRAM_ID) => PublicKey.findProgramAddressSync(seeds, program)[0]
export const configPda = () => pda([Buffer.from('config')])
export const authorityPda = () => pda([Buffer.from('authority')])
export const porpsMarketPda = (pmMarket: PublicKey) => pda([Buffer.from('pmkt'), pmMarket.toBuffer()])
export const auditPda = (pmMarket: PublicKey) => pda([Buffer.from('audit'), pmMarket.toBuffer()])
export const pmMarketPda = (marketId: bigint | number) => pda([Buffer.from('market'), u64(marketId)], PM_AMM_PROGRAM_ID)
export const pmYesMint = (m: PublicKey) => pda([Buffer.from('yes_mint'), m.toBuffer()], PM_AMM_PROGRAM_ID)
export const pmNoMint = (m: PublicKey) => pda([Buffer.from('no_mint'), m.toBuffer()], PM_AMM_PROGRAM_ID)
export const pmVault = (m: PublicKey) => pda([Buffer.from('vault'), m.toBuffer()], PM_AMM_PROGRAM_ID)
export const pmLpPosition = (m: PublicKey, owner: PublicKey) => pda([Buffer.from('lp'), m.toBuffer(), owner.toBuffer()], PM_AMM_PROGRAM_ID)
export const metadataPda = (mint: PublicKey) => pda([Buffer.from('metadata'), METADATA_PROGRAM_ID.toBuffer(), mint.toBuffer()], METADATA_PROGRAM_ID)
export const ata = (owner: PublicKey, mint: PublicKey) => pda([owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()], ATA_PROGRAM_ID)

// ---------- config ----------
export interface ConfigParams {
  feedId: string // hex
  maxOpenAgeSecs: number
  maxSettleDelaySecs: number
  maxConfBps: number
  minDurationSecs: number
}
export const DEFAULT_PARAMS: ConfigParams = {
  feedId: SOL_USD_FEED_ID,
  maxOpenAgeSecs: 120,
  maxSettleDelaySecs: 120,
  maxConfBps: 50,
  minDurationSecs: 300,
}
const encParams = (p: ConfigParams) =>
  Buffer.concat([Buffer.from(p.feedId, 'hex'), u32(p.maxOpenAgeSecs), u32(p.maxSettleDelaySecs), u16(p.maxConfBps), u32(p.minDurationSecs)])

// ---------- instructions ----------
export function initializeIx(admin: PublicKey, params: ConfigParams = DEFAULT_PARAMS, collateralMint = MUSDC_MINT) {
  return new TransactionInstruction({
    programId: RESOLVER_PROGRAM_ID,
    keys: [
      { pubkey: admin, isSigner: true, isWritable: true },
      { pubkey: configPda(), isSigner: false, isWritable: true },
      { pubkey: authorityPda(), isSigner: false, isWritable: false },
      { pubkey: collateralMint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([ixDisc('initialize'), encParams(params)]),
  })
}

export function updateConfigIx(admin: PublicKey, params: ConfigParams, newAdmin?: PublicKey) {
  return new TransactionInstruction({
    programId: RESOLVER_PROGRAM_ID,
    keys: [
      { pubkey: admin, isSigner: true, isWritable: false },
      { pubkey: configPda(), isSigner: false, isWritable: true },
    ],
    data: Buffer.concat([ixDisc('update_config'), encParams(params), newAdmin ? Buffer.concat([Buffer.from([1]), newAdmin.toBuffer()]) : Buffer.from([0])]),
  })
}

export interface CreateMarketArgs {
  admin: PublicKey
  marketId: bigint | number
  endTs: number
  horizonSecs: number
  name: string
  initialPriceBps?: number
  /** Top the authority PDA up to this many lamports before pm-AMM charges it rent. */
  authorityTopupTo?: bigint | number
  priceUpdate?: PublicKey
  collateralMint?: PublicKey
}
export const DEFAULT_AUTHORITY_TOPUP = 60_000_000n // 0.06 SOL covers one market's rent (≈0.04)

export function createMarketIx(a: CreateMarketArgs) {
  const mint = a.collateralMint ?? MUSDC_MINT
  const m = pmMarketPda(a.marketId)
  const yes = pmYesMint(m)
  const no = pmNoMint(m)
  const auth = authorityPda()
  const k = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({ pubkey, isSigner, isWritable })
  return new TransactionInstruction({
    programId: RESOLVER_PROGRAM_ID,
    keys: [
      k(a.admin, true, true),
      k(configPda(), true),
      k(auth, true),
      k(porpsMarketPda(m), true),
      k(a.priceUpdate ?? PYTH_SOL_USD_ACCOUNT),
      k(m, true),
      k(mint),
      k(yes, true),
      k(no, true),
      k(pmVault(m), true),
      k(metadataPda(yes), true),
      k(metadataPda(no), true),
      k(ata(auth, mint), true),
      k(METADATA_PROGRAM_ID),
      k(TOKEN_PROGRAM_ID),
      k(ATA_PROGRAM_ID),
      k(SystemProgram.programId),
      k(SYSVAR_RENT_PUBKEY),
      k(PM_AMM_PROGRAM_ID),
    ],
    data: Buffer.concat([
      ixDisc('create_market'),
      u64(a.marketId),
      i64(a.endTs),
      u32(a.horizonSecs),
      str(a.name),
      u16(a.initialPriceBps ?? 5000),
      u64(a.authorityTopupTo ?? DEFAULT_AUTHORITY_TOPUP),
    ]),
  })
}

export function resolveIx(resolver: PublicKey, pmMarket: PublicKey, priceUpdate: PublicKey = PYTH_SOL_USD_ACCOUNT) {
  const k = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({ pubkey, isSigner, isWritable })
  return new TransactionInstruction({
    programId: RESOLVER_PROGRAM_ID,
    keys: [
      k(resolver, true, true),
      k(configPda(), true),
      k(authorityPda()),
      k(porpsMarketPda(pmMarket), true),
      k(auditPda(pmMarket), true),
      k(pmMarket, true),
      k(priceUpdate),
      k(PM_AMM_PROGRAM_ID),
      k(SystemProgram.programId),
    ],
    data: ixDisc('resolve'),
  })
}

export function sweepFeesIx(admin: PublicKey, to: PublicKey, amount: bigint | number, mint = MUSDC_MINT) {
  const auth = authorityPda()
  return new TransactionInstruction({
    programId: RESOLVER_PROGRAM_ID,
    keys: [
      { pubkey: admin, isSigner: true, isWritable: false },
      { pubkey: configPda(), isSigner: false, isWritable: false },
      { pubkey: auth, isSigner: false, isWritable: false },
      { pubkey: ata(auth, mint), isSigner: false, isWritable: true },
      { pubkey: to, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([ixDisc('sweep_fees'), u64(amount)]),
  })
}

export function withdrawSolIx(admin: PublicKey, lamports: bigint | number) {
  return new TransactionInstruction({
    programId: RESOLVER_PROGRAM_ID,
    keys: [
      { pubkey: admin, isSigner: true, isWritable: true },
      { pubkey: configPda(), isSigner: false, isWritable: false },
      { pubkey: authorityPda(), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([ixDisc('withdraw_sol'), u64(lamports)]),
  })
}

/** pm-AMM deposit_liquidity from `signer`'s own collateral ATA (LP position belongs to signer, not the PDA). */
export function pmDepositLiquidityIx(signer: PublicKey, pmMarket: PublicKey, amount: bigint | number, mint = MUSDC_MINT) {
  return new TransactionInstruction({
    programId: PM_AMM_PROGRAM_ID,
    keys: [
      { pubkey: signer, isSigner: true, isWritable: true },
      { pubkey: pmMarket, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: pmVault(pmMarket), isSigner: false, isWritable: true },
      { pubkey: ata(signer, mint), isSigner: false, isWritable: true },
      { pubkey: pmLpPosition(pmMarket, signer), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([Buffer.from([245, 99, 59, 25, 151, 71, 233, 249]), u64(amount)]),
  })
}

// ---------- decoders ----------
export interface ConfigAccount extends ConfigParams {
  admin: PublicKey; collateralMint: PublicKey; marketsCreated: bigint; marketsResolved: bigint; authorityBump: number; bump: number
}
export function decodeConfig(d: Buffer): ConfigAccount {
  if (!d.subarray(0, 8).equals(accDisc('Config'))) throw new Error('not a porps Config')
  let o = 8
  const admin = new PublicKey(d.subarray(o, (o += 32)))
  const collateralMint = new PublicKey(d.subarray(o, (o += 32)))
  const feedId = d.subarray(o, (o += 32)).toString('hex')
  const maxOpenAgeSecs = d.readUInt32LE(o); o += 4
  const maxSettleDelaySecs = d.readUInt32LE(o); o += 4
  const maxConfBps = d.readUInt16LE(o); o += 2
  const minDurationSecs = d.readUInt32LE(o); o += 4
  const marketsCreated = d.readBigUInt64LE(o); o += 8
  const marketsResolved = d.readBigUInt64LE(o); o += 8
  return { admin, collateralMint, feedId, maxOpenAgeSecs, maxSettleDelaySecs, maxConfBps, minDurationSecs, marketsCreated, marketsResolved, authorityBump: d[o], bump: d[o + 1] }
}

export interface PorpsMarketAccount {
  pmMarket: PublicKey; marketId: bigint; horizonSecs: number; startTs: number; endTs: number
  strikePrice: bigint; strikeConf: bigint; strikeExpo: number; strikePublishTime: number; resolved: boolean
}
export function decodePorpsMarket(d: Buffer): PorpsMarketAccount {
  if (!d.subarray(0, 8).equals(accDisc('PorpsMarket'))) throw new Error('not a PorpsMarket')
  let o = 8
  const pmMarket = new PublicKey(d.subarray(o, (o += 32)))
  const marketId = d.readBigUInt64LE(o); o += 8
  const horizonSecs = d.readUInt32LE(o); o += 4
  const startTs = Number(d.readBigInt64LE(o)); o += 8
  const endTs = Number(d.readBigInt64LE(o)); o += 8
  const strikePrice = d.readBigInt64LE(o); o += 8
  const strikeConf = d.readBigUInt64LE(o); o += 8
  const strikeExpo = d.readInt32LE(o); o += 4
  const strikePublishTime = Number(d.readBigInt64LE(o)); o += 8
  return { pmMarket, marketId, horizonSecs, startTs, endTs, strikePrice, strikeConf, strikeExpo, strikePublishTime, resolved: d[o] === 1 }
}

export interface AuditAccount {
  pmMarket: PublicKey; marketId: bigint; strikePrice: bigint; strikeExpo: number; price: bigint; conf: bigint; expo: number
  publishTime: number; feedId: string; priceUpdate: PublicKey; outcome: 'up' | 'down'; resolver: PublicKey; resolvedSlot: bigint; resolvedTs: number
}
export function decodeAudit(d: Buffer): AuditAccount {
  if (!d.subarray(0, 8).equals(accDisc('Audit'))) throw new Error('not an Audit')
  let o = 8
  const pmMarket = new PublicKey(d.subarray(o, (o += 32)))
  const marketId = d.readBigUInt64LE(o); o += 8
  const strikePrice = d.readBigInt64LE(o); o += 8
  const strikeExpo = d.readInt32LE(o); o += 4
  const price = d.readBigInt64LE(o); o += 8
  const conf = d.readBigUInt64LE(o); o += 8
  const expo = d.readInt32LE(o); o += 4
  const publishTime = Number(d.readBigInt64LE(o)); o += 8
  const feedId = d.subarray(o, (o += 32)).toString('hex')
  const priceUpdate = new PublicKey(d.subarray(o, (o += 32)))
  const outcome = d[o] === 0 ? 'up' : 'down'; o += 1
  const resolver = new PublicKey(d.subarray(o, (o += 32)))
  const resolvedSlot = d.readBigUInt64LE(o); o += 8
  const resolvedTs = Number(d.readBigInt64LE(o))
  return { pmMarket, marketId, strikePrice, strikeExpo, price, conf, expo, publishTime, feedId, priceUpdate, outcome, resolver, resolvedSlot, resolvedTs }
}

export interface PythPrint { feedId: string; price: bigint; conf: bigint; exponent: number; publishTime: number; fullyVerified: boolean }
export function decodePriceUpdateV2(d: Buffer): PythPrint {
  let o = 8 + 32
  const level = d[o]
  o += level === 1 ? 1 : 2
  const feedId = d.subarray(o, (o += 32)).toString('hex')
  return { feedId, price: d.readBigInt64LE(o), conf: d.readBigUInt64LE(o + 8), exponent: d.readInt32LE(o + 16), publishTime: Number(d.readBigInt64LE(o + 20)), fullyVerified: level === 1 }
}

/** Encode a PriceUpdateV2 (used by tests to fake Pyth accounts). */
export function encodePriceUpdateV2(p: { feedId: string; price: bigint; conf: bigint; exponent: number; publishTime: number; fullyVerified?: boolean; writeAuthority?: PublicKey }) {
  const level = p.fullyVerified === false ? Buffer.from([0, 3]) : Buffer.from([1])
  return Buffer.concat([
    accDisc('PriceUpdateV2'),
    (p.writeAuthority ?? PublicKey.default).toBuffer(),
    level,
    Buffer.from(p.feedId, 'hex'),
    i64(p.price), u64(p.conf), (() => { const b = Buffer.alloc(4); b.writeInt32LE(p.exponent); return b })(),
    i64(p.publishTime), i64(p.publishTime - 1), i64(p.price), u64(p.conf), u64(0),
  ])
}

/** Off-chain mirror of the program's resolve checks. Returns null if OK, else the reason. */
export function checkSettlePrint(print: PythPrint, cfg: ConfigParams, m: { endTs: number }, owner?: PublicKey): string | null {
  if (owner && !owner.equals(PYTH_RECEIVER_ID)) return 'BadPriceOwner'
  if (!print.fullyVerified) return 'PriceNotFullyVerified'
  if (print.feedId !== cfg.feedId) return 'WrongFeed'
  if (print.price <= 0n) return 'NonPositivePrice'
  if (print.conf * 10_000n > print.price * BigInt(cfg.maxConfBps)) return 'ConfidenceTooWide'
  if (print.publishTime < m.endTs) return 'PriceBeforeExpiry'
  if (print.publishTime > m.endTs + cfg.maxSettleDelaySecs) return 'PriceOutsideSettleWindow'
  return null
}
