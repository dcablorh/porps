/**
 * Decode SOLGO program events (Anchor `emit!`, logged as "Program data: <base64>")
 * from transaction logs, and look events up by position address.
 */
import type { Address, Signature } from '@solana/kit'
import {
  getLuckyRevealedEventDecoder,
  getPositionOpenedEventDecoder,
  getPositionRefundedEventDecoder,
  getPositionSettledEventDecoder,
  LUCKY_REVEALED_EVENT_DISCRIMINATOR,
  POSITION_OPENED_EVENT_DISCRIMINATOR,
  POSITION_REFUNDED_EVENT_DISCRIMINATOR,
  POSITION_SETTLED_EVENT_DISCRIMINATOR,
  type LuckyRevealedEvent,
  type PositionOpenedEvent,
  type PositionRefundedEvent,
  type PositionSettledEvent,
} from '@project/anchor'

export type SolgoEvent =
  | { kind: 'opened'; data: PositionOpenedEvent }
  | { kind: 'settled'; data: PositionSettledEvent }
  | { kind: 'refunded'; data: PositionRefundedEvent }
  | { kind: 'revealed'; data: LuckyRevealedEvent }

const PREFIX = 'Program data: '

function b64ToBytes(b64: string): Uint8Array {
  const bin = globalThis.atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const startsWith = (d: Uint8Array, disc: ArrayLike<number>) => {
  if (d.length < disc.length) return false
  for (let i = 0; i < disc.length; i++) if (d[i] !== disc[i]) return false
  return true
}

export function parseSolgoEvents(logs: readonly string[] | null | undefined): SolgoEvent[] {
  const out: SolgoEvent[] = []
  for (const line of logs ?? []) {
    if (!line.startsWith(PREFIX)) continue
    let d: Uint8Array
    try {
      d = b64ToBytes(line.slice(PREFIX.length))
    } catch {
      continue
    }
    try {
      if (startsWith(d, POSITION_SETTLED_EVENT_DISCRIMINATOR)) out.push({ kind: 'settled', data: getPositionSettledEventDecoder().decode(d) })
      else if (startsWith(d, POSITION_OPENED_EVENT_DISCRIMINATOR)) out.push({ kind: 'opened', data: getPositionOpenedEventDecoder().decode(d) })
      else if (startsWith(d, POSITION_REFUNDED_EVENT_DISCRIMINATOR)) out.push({ kind: 'refunded', data: getPositionRefundedEventDecoder().decode(d) })
      else if (startsWith(d, LUCKY_REVEALED_EVENT_DISCRIMINATOR)) out.push({ kind: 'revealed', data: getLuckyRevealedEventDecoder().decode(d) })
    } catch {
      // not one of ours / truncated: ignore
    }
  }
  return out
}

type TxFetcher = {
  getSignaturesForAddress: (a: Address, c?: { limit?: number; before?: Signature; until?: Signature }) => { send: () => Promise<readonly { signature: Signature; err: unknown; blockTime: bigint | null }[]> }
  getTransaction: (s: Signature, c: { maxSupportedTransactionVersion: 0; encoding: 'json'; commitment?: 'confirmed' }) => { send: () => Promise<{ blockTime: bigint | null; meta: { logMessages?: readonly string[] | null } | null } | null> }
}

/** Events emitted by a transaction, or [] if it can't be fetched. */
export async function eventsForSignature(rpc: TxFetcher, signature: Signature): Promise<SolgoEvent[]> {
  for (let i = 0; i < 6; i++) {
    const tx = await rpc.getTransaction(signature, { maxSupportedTransactionVersion: 0, encoding: 'json', commitment: 'confirmed' }).send()
    if (tx) return parseSolgoEvents(tx.meta?.logMessages)
    await new Promise((r) => setTimeout(r, 500))
  }
  return []
}

/**
 * Find what happened to a (possibly already closed) position by scanning the
 * transactions that touched its address. Works whether the player, the relayer
 * or the keeper sent the settle/reveal.
 */
export async function findPositionEvents(rpc: TxFetcher, position: Address, limit = 12) {
  const sigs = await rpc.getSignaturesForAddress(position, { limit }).send()
  const found: { opened?: PositionOpenedEvent; revealed?: LuckyRevealedEvent; settled?: PositionSettledEvent; refunded?: PositionRefundedEvent; settleSignature?: Signature } = {}
  for (const s of sigs) {
    if (s.err) continue
    const tx = await rpc.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, encoding: 'json', commitment: 'confirmed' }).send()
    for (const e of parseSolgoEvents(tx?.meta?.logMessages)) {
      if (e.data.position !== position) continue
      if (e.kind === 'opened') found.opened = e.data
      if (e.kind === 'revealed') found.revealed = e.data
      if (e.kind === 'settled') {
        found.settled = e.data
        found.settleSignature = s.signature
      }
      if (e.kind === 'refunded') found.refunded = e.data
    }
  }
  return found
}
