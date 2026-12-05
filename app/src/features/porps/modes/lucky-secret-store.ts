/**
 * Lucky secrets live in memory AND expo-secure-store until the reveal confirms.
 * Losing the secret before reveal forfeits the stake (30s window), so we persist
 * it before the commit transaction is even sent.
 */
import * as SecureStore from 'expo-secure-store'
import type { Address } from '@solana/kit'

export interface PendingLucky {
  user: Address
  nonce: string // bigint as decimal string
  position: Address
  secretHex: string
  savedAt: number // ms
}

const INDEX_KEY = 'solgo.lucky.index.v1' // storage key kept so saved reveal secrets survive the rename
const keyFor = (position: string) => `solgo.lucky.${position.slice(0, 24)}`
const memory = new Map<string, PendingLucky>()

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
export const fromHex = (h: string) => new Uint8Array((h.match(/.{2}/g) ?? []).map((x) => parseInt(x, 16)))

async function readIndex(): Promise<string[]> {
  try {
    return JSON.parse((await SecureStore.getItemAsync(INDEX_KEY)) ?? '[]') as string[]
  } catch {
    return []
  }
}

export async function savePendingLucky(p: PendingLucky) {
  memory.set(p.position, p)
  const idx = await readIndex()
  if (!idx.includes(p.position)) idx.push(p.position)
  await SecureStore.setItemAsync(keyFor(p.position), JSON.stringify(p))
  await SecureStore.setItemAsync(INDEX_KEY, JSON.stringify(idx))
}

export async function removePendingLucky(position: string) {
  memory.delete(position)
  const idx = (await readIndex()).filter((x) => x !== position)
  await SecureStore.deleteItemAsync(keyFor(position)).catch(() => {})
  await SecureStore.setItemAsync(INDEX_KEY, JSON.stringify(idx))
}

export async function listPendingLucky(): Promise<PendingLucky[]> {
  const out: PendingLucky[] = []
  for (const position of await readIndex()) {
    const hit = memory.get(position)
    if (hit) {
      out.push(hit)
      continue
    }
    try {
      const raw = await SecureStore.getItemAsync(keyFor(position))
      if (raw) out.push(JSON.parse(raw) as PendingLucky)
    } catch {
      // unreadable entry: drop it from the index lazily
    }
  }
  return out
}
