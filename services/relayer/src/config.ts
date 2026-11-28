import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { createKeyPairSignerFromBytes, type KeyPairSigner } from '@solana/kit'

const env = process.env
const expand = (p: string) => p.replace(/^~(?=\/|$)/, homedir())
const num = (name: string, fallback: number) => {
  const v = env[name]
  if (v === undefined || v === '') return fallback
  const n = Number(v)
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number, got "${v}"`)
  return n
}
const bool = (name: string, fallback: boolean) => {
  const v = env[name]
  if (v === undefined || v === '') return fallback
  return v === '1' || v.toLowerCase() === 'true'
}

export const config = {
  rpcUrl: env.RPC_URL ?? 'https://api.devnet.solana.com',
  wsUrl: env.WS_URL,
  port: num('PORT', 8787),
  host: env.HOST ?? '0.0.0.0',
  /** Fee-payer keypair JSON. Must live outside the repo. */
  feePayerKeypairPath: expand(env.FEE_PAYER_KEYPAIR ?? '/home/box/solgo-keys/relayer.json'),
  /** Keeper signer; defaults to the fee payer. */
  keeperKeypairPath: env.KEEPER_KEYPAIR ? expand(env.KEEPER_KEYPAIR) : undefined,
  /** Serverless: the fee-payer keypair JSON array as an env var (Vercel Sensitive). Takes precedence over the file. */
  feePayerSecret: env.FEE_PAYER_SECRET_KEY,
  runRelayer: bool('RUN_RELAYER', true),
  runKeeper: bool('RUN_KEEPER', true),

  // Sponsorship policy
  maxComputeUnitLimit: num('MAX_COMPUTE_UNIT_LIMIT', 200_000),
  maxComputeUnitPriceMicroLamports: num('MAX_COMPUTE_UNIT_PRICE', 50_000),
  maxInstructions: num('MAX_INSTRUCTIONS', 4),
  rateLimitPerMinute: num('RATE_LIMIT_PER_MINUTE', 6),
  rateLimitPerDay: num('RATE_LIMIT_PER_DAY', 200),
  /** Refuse to sponsor when the fee payer drops below this (keeps the keeper alive). */
  minFeePayerLamports: num('MIN_FEE_PAYER_LAMPORTS', 20_000_000),
  /** Comma-separated origins for CORS (app is native, so mainly for web/dev). */
  corsOrigins: (env.CORS_ORIGINS ?? '*').split(',').map((s) => s.trim()),

  // Keeper
  keeperIntervalMs: num('KEEPER_INTERVAL_MS', 4_000),
  /** Seconds to wait after expiry before the first settle attempt. */
  settleDelaySecs: num('SETTLE_DELAY_SECS', 1),
  /** Must match REFUND_GRACE_SECS in programs/solgo/src/constants.rs. */
  refundGraceSecs: num('REFUND_GRACE_SECS', 300),
  /** Settle price accounts for UNPINNED assets: "0:<PriceUpdateV2 addr>,1:<addr>". Pinned assets use their pin. */
  priceAccounts: Object.fromEntries(
    (env.PRICE_ACCOUNTS ?? '')
      .split(',')
      .map((kv) => kv.trim().split(':'))
      .filter((kv) => kv.length === 2 && kv[1])
      .map(([k, v]) => [Number(k), v]),
  ) as Record<number, string>,
  /** Optional JSON file to persist bet history across restarts (e.g. ./data/history.json). */
  historyFile: env.HISTORY_FILE ? expand(env.HISTORY_FILE) : undefined,
  logLevel: env.LOG_LEVEL ?? 'info',
}

export async function loadSignerFromEnv(): Promise<KeyPairSigner | undefined> {
  if (!config.feePayerSecret) return undefined
  return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(config.feePayerSecret)))
}

export async function loadSigner(path: string): Promise<KeyPairSigner> {
  let raw: string
  try {
    raw = readFileSync(path, 'utf8')
  } catch {
    throw new Error(`cannot read keypair at ${path} (generate with: solana-keygen new -o ${path})`)
  }
  return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(raw)))
}

export function log(level: 'debug' | 'info' | 'warn' | 'error', msg: string, extra?: Record<string, unknown>) {
  const order = { debug: 0, info: 1, warn: 2, error: 3 }
  if (order[level] < order[(config.logLevel as keyof typeof order) ?? 'info']) return
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...extra }, (_k, v) =>
    typeof v === 'bigint' ? v.toString() : v,
  )
  if (level === 'error' || level === 'warn') console.error(line)
  else console.log(line)
}
