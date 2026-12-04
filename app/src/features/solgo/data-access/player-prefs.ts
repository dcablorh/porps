/**
 * Player prefs (responsible-play + feel), persisted in AsyncStorage and readable synchronously
 * from non-React code (haptic.ts, the send guard). Single source of truth for onboarding too.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSyncExternalStore } from 'react'

export interface PlayerPrefs {
  adult: boolean
  playMoneyAck: boolean
  /** Daily loss limit in PLAY. Lowering applies at once; raising takes effect after 24h (spec §19). */
  lossLimitPlay: number
  lowData: boolean
  haptics: boolean
  sounds: boolean
  /** Device shell finish: frosted orange (default) or smoked clear. */
  shell?: 'orange' | 'smoked'
}

export interface PendingLimit {
  value: number
  /** unix ms */
  effectiveAt: number
}

export interface PrefsState {
  loaded: boolean
  done: boolean
  prefs: PlayerPrefs
  pendingLimit?: PendingLimit
}

export const DEFAULT_PREFS: PlayerPrefs = {
  adult: false,
  playMoneyAck: false,
  lossLimitPlay: 1000,
  lowData: false,
  haptics: true,
  sounds: true,
  shell: 'orange',
}
export const LIMIT_RAISE_DELAY_MS = 24 * 60 * 60 * 1000

const KEY = 'solgo.onboarding.v1'
let state: PrefsState = { loaded: false, done: false, prefs: DEFAULT_PREFS }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function persist() {
  const { done, prefs, pendingLimit } = state
  AsyncStorage.setItem(KEY, JSON.stringify({ done, prefs, pendingLimit })).catch(() => undefined)
}

/** Apply a due pending raise. */
function resolve(s: PrefsState, now = Date.now()): PrefsState {
  if (s.pendingLimit && now >= s.pendingLimit.effectiveAt)
    return { ...s, prefs: { ...s.prefs, lossLimitPlay: s.pendingLimit.value }, pendingLimit: undefined }
  return s
}

AsyncStorage.getItem(KEY)
  .then((raw) => {
    const saved = raw ? (JSON.parse(raw) as Partial<PrefsState>) : null
    state = resolve({
      loaded: true,
      done: !!saved?.done,
      prefs: { ...DEFAULT_PREFS, ...saved?.prefs },
      pendingLimit: saved?.pendingLimit,
    })
    emit()
  })
  .catch(() => {
    state = { ...state, loaded: true }
    emit()
  })

export const getPrefsState = () => (state = resolve(state))
export const hapticsEnabled = () => state.prefs.haptics
/** Sound cues play only when the ♪ pref is on and Low-data is off (console-spec §8.2 + S7). */
export const soundsEnabled = () => state.prefs.sounds && !state.prefs.lowData
export const effectiveLimitPlay = () => getPrefsState().prefs.lossLimitPlay

export function usePrefsState(): PrefsState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getPrefsState,
    getPrefsState,
  )
}

export function updatePrefs(patch: Partial<PlayerPrefs>) {
  state = { ...state, prefs: { ...state.prefs, ...patch } }
  persist()
  emit()
}

export function finishOnboarding(prefs: PlayerPrefs) {
  state = { ...state, done: true, prefs, pendingLimit: undefined }
  persist()
  emit()
}

/** Lower now; raise only after 24h. Returns 'now' | 'in24h'. */
export function setLossLimit(valuePlay: number, now = Date.now()): 'now' | 'in24h' {
  const current = getPrefsState().prefs.lossLimitPlay
  if (valuePlay <= current) {
    state = { ...state, prefs: { ...state.prefs, lossLimitPlay: valuePlay }, pendingLimit: undefined }
    persist()
    emit()
    return 'now'
  }
  state = { ...state, pendingLimit: { value: valuePlay, effectiveAt: now + LIMIT_RAISE_DELAY_MS } }
  persist()
  emit()
  return 'in24h'
}
