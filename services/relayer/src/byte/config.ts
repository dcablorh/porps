/**
 * PORPS x Byte: configuration. All key material comes from env (Vercel Sensitive) or files outside the repo.
 *
 *   BYTE_HOUSE_SECRET_KEY  house keypair as a JSON byte array (funds runs, pays fees, receives sweeps)
 *   BYTE_HOUSE_KEYPAIR     same, as a file path (local dev); default /home/box/solgo-keys/byte-house.json
 *   BYTE_RUN_SECRET        server secret (>= 32 chars) that derives every run key and apiKey (HMAC-SHA256)
 */
import { readFileSync } from 'node:fs'
import { createKeyPairSignerFromBytes, type KeyPairSigner } from '@solana/kit'

const env = process.env
const num = (k: string, d: number) => (env[k] && Number.isFinite(Number(env[k])) ? Number(env[k]) : d)

export const LAMPORTS_PER_PLAY = 1_000_000n // 1 PLAY = 0.001 devnet SOL

export const byteConfig = {
  enabled: env.BYTE_ENABLED !== '0',
  /** Starting bankroll per run, in PLAY. */
  startPlay: num('BYTE_START_PLAY', 200),
  /** Extra lamports sent with the bankroll: keeps the run wallet rent-exempt and pays position rent (refunded on settle). */
  rentBufferLamports: BigInt(num('BYTE_RENT_BUFFER_LAMPORTS', 10_000_000)),
  maxRounds: num('BYTE_MAX_ROUNDS', 7),
  stakes: [10, 20, 50],
  durations: [30, 60],
  /** A run that is not finished after this many minutes ends on the next read (no open call). */
  maxRunMinutes: num('BYTE_MAX_RUN_MINUTES', 30),
  /** House guards. */
  startsPerMinutePerIp: num('BYTE_STARTS_PER_MINUTE_PER_IP', 3),
  startsPerHour: num('BYTE_STARTS_PER_HOUR', 30),
  minHouseLamports: BigInt(num('BYTE_MIN_HOUSE_LAMPORTS', 300_000_000)),
  /** Seconds the `wait` action may hold the request (Byte's per-call timeout is 12 s). */
  maxWaitSecs: num('BYTE_MAX_WAIT_SECS', 4),
  publicUrl: (env.BYTE_PUBLIC_URL ?? 'https://solgo-relayer-sigma.vercel.app').replace(/\/$/, ''),
}

let housePromise: Promise<KeyPairSigner> | null = null
export function houseSigner(): Promise<KeyPairSigner> {
  housePromise ??= (async () => {
    const raw = env.BYTE_HOUSE_SECRET_KEY ?? readFileSync(env.BYTE_HOUSE_KEYPAIR ?? '/home/box/solgo-keys/byte-house.json', 'utf8')
    return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(raw)))
  })()
  housePromise.catch(() => (housePromise = null))
  return housePromise
}

export function runSecret(): string {
  const s = env.BYTE_RUN_SECRET
  if (!s || s.length < 32) throw new Error('BYTE_RUN_SECRET is not set (needs >= 32 chars)')
  return s
}
