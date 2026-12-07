/**
 * Missed-window settlement without @pythnetwork/pyth-solana-receiver.
 *
 * That SDK pulls @pythnetwork/solana-utils / jito-ts and a rpc-websockets subpath
 * that current npm releases no longer export, which stalled the keeper on import.
 *
 * This module talks to the Hermes REST API directly and posts a fully verified
 * PriceUpdateV2 (Wormhole encoded-VAA + pyth_solana_receiver::post_update) that
 * porps_resolver will accept. PYTH_API_KEY is required for the public Hermes host.
 */
import {
  ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram,
  Transaction, TransactionInstruction, sendAndConfirmTransaction,
} from '@solana/web3.js'
import { createHash } from 'node:crypto'
import { parseAccumulatorUpdateData, parsePriceFeedMessage } from '@pythnetwork/price-service-sdk'
import * as L from './layout'

export interface HermesResolveResult {
  signature: string
  postSignatures: string[]
  priceSource: 'hermes-historical'
  audit: L.AuditAccount
}

async function fetchConfig(conn: Connection) {
  const a = await conn.getAccountInfo(L.configPda(), 'confirmed')
  return a ? L.decodeConfig(a.data) : null
}
async function fetchPorpsMarket(conn: Connection, pmMarket: PublicKey) {
  const a = await conn.getAccountInfo(L.porpsMarketPda(pmMarket), 'confirmed')
  return a ? L.decodePorpsMarket(a.data) : null
}
async function fetchAudit(conn: Connection, pmMarket: PublicKey) {
  const a = await conn.getAccountInfo(L.auditPda(pmMarket), 'confirmed')
  return a ? L.decodeAudit(a.data) : null
}

export const PYTH_RECEIVER_PROGRAM_ID = L.PYTH_RECEIVER_ID
export const WORMHOLE_PROGRAM_ID = new PublicKey('HDwcJBJXjL9FpJ7UBsYBtaDjsBUhuLCUYoz3zr8SWWaQ')

const VAA_START = 46
const VAA_SPLIT_INDEX = 721
const POST_UPDATE_CU = 35_000
const VERIFY_VAA_CU = 85_000

const disc = (name: string) => createHash('sha256').update(`global:${name}`).digest().subarray(0, 8)

const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }
const vecBytes = (d: Buffer) => Buffer.concat([u32(d.length), d])
const vecProof = (proof: number[][]) => {
  const parts = [u32(proof.length)]
  for (const p of proof) {
    if (p.length !== 20) throw new Error(`merkle proof element must be 20 bytes, got ${p.length}`)
    parts.push(Buffer.from(p))
  }
  return Buffer.concat(parts)
}

export function configPda(receiver = PYTH_RECEIVER_PROGRAM_ID) {
  return PublicKey.findProgramAddressSync([Buffer.from('config')], receiver)[0]
}
export function treasuryPda(id: number, receiver = PYTH_RECEIVER_PROGRAM_ID) {
  return PublicKey.findProgramAddressSync([Buffer.from('treasury'), Buffer.from([id])], receiver)[0]
}
export function guardianSetPda(index: number, wormhole = WORMHOLE_PROGRAM_ID) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(index)
  return PublicKey.findProgramAddressSync([Buffer.from('GuardianSet'), b], wormhole)[0]
}
export function guardianSetIndex(vaa: Buffer) {
  return vaa.readUInt32BE(1)
}

const ix = (programId: PublicKey, keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[], data: Buffer) =>
  new TransactionInstruction({ programId, keys, data })

export function initEncodedVaaIx(writeAuthority: PublicKey, encodedVaa: PublicKey) {
  return ix(WORMHOLE_PROGRAM_ID, [
    { pubkey: writeAuthority, isSigner: true, isWritable: false },
    { pubkey: encodedVaa, isSigner: false, isWritable: true },
  ], disc('init_encoded_vaa'))
}
export function writeEncodedVaaIx(writeAuthority: PublicKey, draftVaa: PublicKey, index: number, data: Buffer) {
  return ix(WORMHOLE_PROGRAM_ID, [
    { pubkey: writeAuthority, isSigner: true, isWritable: false },
    { pubkey: draftVaa, isSigner: false, isWritable: true },
  ], Buffer.concat([disc('write_encoded_vaa'), u32(index), vecBytes(data)]))
}
export function verifyEncodedVaaV1Ix(writeAuthority: PublicKey, draftVaa: PublicKey, guardianSet: PublicKey) {
  return ix(WORMHOLE_PROGRAM_ID, [
    { pubkey: writeAuthority, isSigner: true, isWritable: false },
    { pubkey: draftVaa, isSigner: false, isWritable: true },
    { pubkey: guardianSet, isSigner: false, isWritable: false },
  ], disc('verify_encoded_vaa_v1'))
}
export function closeEncodedVaaIx(writeAuthority: PublicKey, encodedVaa: PublicKey) {
  return ix(WORMHOLE_PROGRAM_ID, [
    { pubkey: writeAuthority, isSigner: true, isWritable: true },
    { pubkey: encodedVaa, isSigner: false, isWritable: true },
  ], disc('close_encoded_vaa'))
}
export function postUpdateIx(opts: {
  payer: PublicKey; encodedVaa: PublicKey; priceUpdate: PublicKey; writeAuthority: PublicKey
  merklePriceUpdate: { message: Buffer; proof: number[][] }; treasuryId: number
}) {
  const data = Buffer.concat([
    disc('post_update'),
    vecBytes(opts.merklePriceUpdate.message),
    vecProof(opts.merklePriceUpdate.proof),
    Buffer.from([opts.treasuryId]),
  ])
  return ix(PYTH_RECEIVER_PROGRAM_ID, [
    { pubkey: opts.payer, isSigner: true, isWritable: true },
    { pubkey: opts.encodedVaa, isSigner: false, isWritable: false },
    { pubkey: configPda(), isSigner: false, isWritable: false },
    { pubkey: treasuryPda(opts.treasuryId), isSigner: false, isWritable: true },
    { pubkey: opts.priceUpdate, isSigner: true, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    { pubkey: opts.writeAuthority, isSigner: true, isWritable: false },
  ], data)
}
export function reclaimRentIx(payer: PublicKey, priceUpdate: PublicKey) {
  return ix(PYTH_RECEIVER_PROGRAM_ID, [
    { pubkey: payer, isSigner: true, isWritable: true },
    { pubkey: priceUpdate, isSigner: false, isWritable: true },
  ], disc('reclaim_rent'))
}

export async function fetchHermesUpdate(feedId: string, endTs: number, hermesUrl: string, apiKey: string, timeoutMs = 8_000): Promise<{ binary: string; publishTime?: number }> {
  const base = hermesUrl.replace(/\/$/, '')
  const id = feedId.startsWith('0x') ? feedId : `0x${feedId}`
  const url = `${base}/v2/updates/price/${endTs}?${new URLSearchParams({ encoding: 'base64' })}&ids[]=${encodeURIComponent(id)}`
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), timeoutMs)
  try {
    const r = await fetch(url, {
      headers: { accept: 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
      signal: ac.signal,
    })
    const text = await r.text()
    if (!r.ok) throw new Error(`Hermes ${r.status}: ${text.slice(0, 180)}`)
    const j = JSON.parse(text) as { binary?: { data?: string[] }; parsed?: { price?: { publish_time?: number } }[] }
    const binary = j.binary?.data?.[0]
    if (!binary) throw new Error('Hermes returned no binary price update')
    const pt = j.parsed?.[0]?.price?.publish_time
    if (pt !== undefined && pt < endTs) throw new Error(`Hermes returned no print at/after ${endTs} (got ${pt})`)
    return { binary, publishTime: pt }
  } finally {
    clearTimeout(timer)
  }
}

async function send(conn: Connection, payer: Keypair, ixs: TransactionInstruction[], signers: Keypair[] = []) {
  return sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [payer, ...signers], { commitment: 'confirmed' })
}

/**
 * Post a fully verified historical PriceUpdateV2 from Hermes and resolve the market against it.
 */
export async function resolveWithHermes(
  conn: Connection,
  wallet: Keypair,
  pmMarket: PublicKey,
  endTs: number,
  feedId: string,
  hermesUrl = process.env.PYTH_HERMES_URL,
): Promise<HermesResolveResult> {
  if (/mainnet/i.test(conn.rpcEndpoint)) throw new Error('porps resolver client is devnet only')
  const apiKey = process.env.PYTH_API_KEY
  if (!hermesUrl) throw new Error('MissedSettleWindow: PYTH_HERMES_URL is not set')
  if (!apiKey) throw new Error('MissedSettleWindow: PYTH_API_KEY is not set (public Hermes returns 401 without a Bearer token)')

  const cfg = await fetchConfig(conn)
  const m = await fetchPorpsMarket(conn, pmMarket)
  if (!cfg) throw new Error('porps resolver not initialized')
  if (!m) throw new Error(`not a porps market: ${pmMarket.toBase58()}`)

  const { binary } = await fetchHermesUpdate(feedId, endTs, hermesUrl, apiKey)
  const acc = parseAccumulatorUpdateData(Buffer.from(binary, 'base64'))
  const want = feedId.replace(/^0x/, '').toLowerCase()
  const update = acc.updates.find((u) => parsePriceFeedMessage(u.message).feedId.toString('hex') === want)
  if (!update) throw new Error(`Hermes update did not include feed ${want}`)
  const parsed = parsePriceFeedMessage(update.message)
  if (parsed.publishTime.toNumber() < endTs) throw new Error(`Hermes print ${parsed.publishTime.toNumber()} is before end_ts ${endTs}`)

  const encodedVaa = Keypair.generate()
  const priceUpdate = Keypair.generate()
  const treasuryId = Math.floor(Math.random() * 256)
  const vaa = acc.vaa
  const encodedSize = vaa.length + VAA_START
  const lamports = await conn.getMinimumBalanceForRentExemption(encodedSize)
  const createVaa = SystemProgram.createAccount({
    fromPubkey: wallet.publicKey,
    newAccountPubkey: encodedVaa.publicKey,
    lamports,
    space: encodedSize,
    programId: WORMHOLE_PROGRAM_ID,
  })
  const guardian = guardianSetPda(guardianSetIndex(vaa))

  const postSigs: string[] = []
  postSigs.push(await send(conn, wallet, [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
    createVaa,
    initEncodedVaaIx(wallet.publicKey, encodedVaa.publicKey),
    writeEncodedVaaIx(wallet.publicKey, encodedVaa.publicKey, 0, vaa.subarray(0, Math.min(VAA_SPLIT_INDEX, vaa.length))),
  ], [encodedVaa]))

  const second: TransactionInstruction[] = [ComputeBudgetProgram.setComputeUnitLimit({ units: VERIFY_VAA_CU + 50_000 })]
  if (vaa.length > VAA_SPLIT_INDEX) {
    second.push(writeEncodedVaaIx(wallet.publicKey, encodedVaa.publicKey, VAA_SPLIT_INDEX, vaa.subarray(VAA_SPLIT_INDEX)))
  }
  second.push(verifyEncodedVaaV1Ix(wallet.publicKey, encodedVaa.publicKey, guardian))
  postSigs.push(await send(conn, wallet, second))

  const resolveSig = await send(conn, wallet, [
    ComputeBudgetProgram.setComputeUnitLimit({ units: POST_UPDATE_CU + 200_000 }),
    postUpdateIx({
      payer: wallet.publicKey,
      encodedVaa: encodedVaa.publicKey,
      priceUpdate: priceUpdate.publicKey,
      writeAuthority: wallet.publicKey,
      merklePriceUpdate: { message: update.message, proof: update.proof },
      treasuryId,
    }),
    L.resolveIx(wallet.publicKey, pmMarket, priceUpdate.publicKey),
  ], [priceUpdate])

  await send(conn, wallet, [
    reclaimRentIx(wallet.publicKey, priceUpdate.publicKey),
    closeEncodedVaaIx(wallet.publicKey, encodedVaa.publicKey),
  ]).catch(() => { /* rent reclaim is best-effort after a successful resolve */ })

  const audit = await fetchAudit(conn, pmMarket)
  if (!audit) throw new Error(`resolve did not land; sigs=${[...postSigs, resolveSig].join(',')}`)
  return { signature: resolveSig, postSignatures: postSigs, priceSource: 'hermes-historical', audit }
}
