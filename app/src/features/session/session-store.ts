/**
 * Session state + persistence. The seed goes to expo-secure-store (Android Keystore-backed).
 * If secure storage is unavailable (web, or a device error) the session lives in memory only and
 * `storage` is 'memory': the key is gone when the app is closed, so the UI says so and asks the
 * player to End the session (sweep) before leaving.
 *
 * States: none → active (bets use the session key) → ending (no new bets; sweep now, keep the key
 * until open rounds settle and their payouts are swept) → none.
 * On app start a stored session comes back as `suspended` until the player taps Resume.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { useSyncExternalStore } from 'react'
import type { Address } from '@solana/kit'
import { fromHex, sessionSignerFromSeed, toHex, type SessionSigner } from './session-core'

const KEY = 'solgo.session.v1'
const PAST_KEY = 'solgo.session.past.v1'

export type SessionStatus = 'none' | 'suspended' | 'active' | 'ending'
export interface SessionRecord {
  address: Address
  owner: Address
  budgetLamports: string
  startedAt: number
  status: Exclude<SessionStatus, 'none'>
}
export interface SessionState {
  loaded: boolean
  status: SessionStatus
  record: SessionRecord | null
  storage: 'secure' | 'memory'
  /** Earlier session keys (already ended): kept so My Bets / loss limit still see their rounds. */
  past: Address[]
}

let seed: Uint8Array | null = null
let signer: SessionSigner | null = null
let state: SessionState = { loaded: false, status: 'none', record: null, storage: 'secure', past: [] }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
function set(next: Partial<SessionState>) {
  state = { ...state, ...next }
  emit()
}

async function secureAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false
  try {
    return await SecureStore.isAvailableAsync()
  } catch {
    return false
  }
}

async function persist() {
  if (state.storage !== 'secure') return
  if (!state.record || !seed) {
    await SecureStore.deleteItemAsync(KEY).catch(() => undefined)
    return
  }
  await SecureStore.setItemAsync(KEY, JSON.stringify({ ...state.record, seedHex: toHex(seed) }), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  })
}

export async function loadSession(): Promise<void> {
  if (state.loaded) return
  const past = (JSON.parse((await AsyncStorage.getItem(PAST_KEY).catch(() => null)) ?? '[]') as Address[]) ?? []
  const secure = await secureAvailable()
  if (!secure) {
    set({ loaded: true, storage: 'memory', past })
    return
  }
  try {
    const raw = await SecureStore.getItemAsync(KEY)
    if (raw) {
      const r = JSON.parse(raw) as SessionRecord & { seedHex: string }
      seed = fromHex(r.seedHex)
      signer = sessionSignerFromSeed(seed)
      if (signer.address !== r.address) throw new Error('stored session key does not match its address')
      const { seedHex: _drop, ...record } = r
      void _drop
      // An "ending" session keeps sweeping in the background; anything else waits for Resume.
      const status = record.status === 'ending' ? 'ending' : 'suspended'
      set({ loaded: true, storage: 'secure', record: { ...record, status }, status, past })
      return
    }
  } catch (e) {
    console.warn('[session] could not read stored session', e)
  }
  set({ loaded: true, storage: 'secure', past })
}

export async function createSession(newSeed: Uint8Array, owner: Address, budgetLamports: bigint): Promise<SessionSigner> {
  await loadSession()
  seed = newSeed
  signer = sessionSignerFromSeed(newSeed)
  const record: SessionRecord = {
    address: signer.address,
    owner,
    budgetLamports: budgetLamports.toString(),
    startedAt: Date.now(),
    status: 'active',
  }
  set({ record, status: 'active' })
  // Persist BEFORE funding so a crash between funding and the first bet can't lose the key.
  await persist()
  return signer
}

export async function setSessionStatus(status: Exclude<SessionStatus, 'none'>) {
  if (!state.record) return
  set({ record: { ...state.record, status }, status })
  await persist()
}

/** Forget the key (after a successful final sweep, or if funding never landed). */
export async function forgetSession() {
  const addr = state.record?.address
  const past = addr && !state.past.includes(addr) ? [...state.past, addr].slice(-20) : state.past
  seed = null
  signer = null
  set({ record: null, status: 'none', past })
  await persist()
  await AsyncStorage.setItem(PAST_KEY, JSON.stringify(past)).catch(() => undefined)
}

export const getSessionState = () => state

// Preview builds only (EXPO_PUBLIC_CONSOLE_PREVIEW=1, web): lets the screenshot script fake a session state.
if (Platform.OS === 'web' && process.env.EXPO_PUBLIC_CONSOLE_PREVIEW === '1') {
  ;(globalThis as unknown as { __solgoSession?: (s: SessionStatus) => void }).__solgoSession = (status) =>
    set({
      loaded: true,
      status,
      record:
        status === 'none'
          ? null
          : {
              address: 'SeSs1onKey111111111111111111111111111111111' as Address,
              owner: 'OwnerWa11et11111111111111111111111111111111' as Address,
              budgetLamports: '250000000',
              startedAt: Date.now(),
              status,
            },
    })
}
/** The signer only while bets should use it (active). */
export const getActiveSessionSigner = (): SessionSigner | null => (state.status === 'active' ? signer : null)
/** The signer for sweeping (active, suspended or ending). */
export const getSessionSignerAnyState = (): SessionSigner | null => signer

export function useSession(): SessionState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
    () => state,
  )
}
