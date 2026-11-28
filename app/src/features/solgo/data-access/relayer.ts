/**
 * Gasless relayer client. When EXPO_PUBLIC_RELAYER_URL is set, bets are built
 * with the relayer as fee payer, signed by the wallet first (MWA signTransactions),
 * then POSTed to the relayer which validates, co-signs as fee payer and submits.
 * The player still pays the stake (and the position account rent); only the
 * network fee is sponsored.
 */
import type { Address } from '@solana/kit'

export const RELAYER_URL: string | undefined = process.env.EXPO_PUBLIC_RELAYER_URL?.replace(/\/$/, '') || undefined

export interface RelayerConfig {
  feePayer: Address
  programId: Address
  signingOrder: 'wallet-first'
}

/** Error the relayer returned for a transaction it inspected (policy / simulation). Not worth a direct retry. */
export class RelayerRejected extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'RelayerRejected'
  }
}

let cached: { at: number; value: RelayerConfig } | null = null

export async function fetchRelayerConfig(): Promise<RelayerConfig> {
  if (!RELAYER_URL) throw new Error('relayer not configured')
  if (cached && Date.now() - cached.at < 60_000) return cached.value
  const res = await fetch(`${RELAYER_URL}/v1/config`)
  if (!res.ok) throw new Error(`relayer config ${res.status}`)
  const value = (await res.json()) as RelayerConfig
  cached = { at: Date.now(), value }
  return value
}

export async function submitSponsored(base64Wire: string): Promise<string> {
  const res = await fetch(`${RELAYER_URL}/v1/sponsor`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ transaction: base64Wire }),
  })
  const json = (await res.json().catch(() => ({}))) as { signature?: string; error?: string; logs?: string[] }
  if (res.ok && json.signature) return json.signature
  const msg = json.error ?? `relayer ${res.status}`
  // 400 policy / 422 simulation failed: the tx itself is bad, surface it. 429/5xx: caller may fall back.
  if (res.status === 400 || res.status === 422) {
    const programLog = json.logs?.find((l) => l.includes('Error Message'))
    throw new RelayerRejected(programLog ? `${msg}: ${programLog}` : msg, res.status)
  }
  throw new Error(msg)
}
