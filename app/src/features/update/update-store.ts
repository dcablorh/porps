/**
 * Shared update state for the console banner and the Settings row.
 * Auto-checks on launch and when the app returns to the foreground (throttled to 10 min);
 * Low-data skips auto-checks; a manual "Check for updates" always runs. Android only
 * (the wallet path is Android-only); web preview can fake an update for screenshots.
 */
import Constants from 'expo-constants'
import { useEffect, useSyncExternalStore } from 'react'
import { AppState, Linking, Platform, ToastAndroid } from 'react-native'
import { getPrefsState, usePrefsState } from '../solgo/data-access/player-prefs'
import { AUTO_CHECK_THROTTLE_MS, fetchRemoteVersion, isNewer, type RemoteVersion } from './update-core'

export function installedVersionCode(): number {
  // nativeBuildVersion is the installed Android versionCode (string). expoConfig is the value
  // baked in from app.json, used when native constants are missing (web / preview).
  const raw = Constants.nativeBuildVersion ?? Constants.expoConfig?.android?.versionCode
  const n = typeof raw === 'number' ? raw : parseInt(String(raw ?? ''), 10)
  return Number.isFinite(n) && n > 0 ? n : 0
}

export function installedVersionName(): string {
  return Constants.nativeAppVersion ?? Constants.expoConfig?.version ?? '0.0.0'
}

const PREVIEW = process.env.EXPO_PUBLIC_CONSOLE_PREVIEW === '1'

type State = {
  installedCode: number
  installedName: string
  update: RemoteVersion | null
  checking: boolean
  lastAutoAt: number
  lastError: string | null
}

let state: State = {
  installedCode: installedVersionCode(),
  installedName: installedVersionName(),
  update: null,
  checking: false,
  lastAutoAt: 0,
  lastError: null,
}
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const get = () => state

function toast(text: string) {
  if (Platform.OS === 'android') ToastAndroid.show(text, ToastAndroid.LONG)
  else console.log('[update]', text)
}

function canAutoCheck(): boolean {
  if (Platform.OS === 'android') return true
  return PREVIEW && Platform.OS === 'web'
}

export async function checkForUpdate(reason: 'auto' | 'manual' = 'auto'): Promise<void> {
  if (reason === 'auto') {
    if (!canAutoCheck()) return
    if (getPrefsState().prefs.lowData) return
    if (Date.now() - state.lastAutoAt < AUTO_CHECK_THROTTLE_MS) return
  } else if (Platform.OS !== 'android' && !PREVIEW) {
    toast('Updates are for the Android app.')
    return
  }
  if (reason === 'auto') state = { ...state, lastAutoAt: Date.now() }
  state = { ...state, checking: true, lastError: null }
  emit()
  const remote = await fetchRemoteVersion()
  if (!remote) {
    state = { ...state, checking: false, lastError: 'unavailable' }
    emit()
    if (reason === 'manual') toast("Couldn't reach the update server. Check your connection and try again.")
    return
  }
  const update = isNewer(remote, state.installedCode) ? remote : null
  state = { ...state, checking: false, update, lastError: null }
  emit()
  if (reason === 'manual' && !update) toast("You're up to date.")
}

export async function openUpdate(): Promise<void> {
  const url = state.update?.apk
  if (!url) return
  try {
    await Linking.openURL(url)
  } catch {
    toast('Could not open the download. Try again, or visit solgo-web.vercel.app/solgo.apk')
  }
}

export function useAppUpdate() {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    get,
    get,
  )
  return { ...s, check: checkForUpdate, open: openUpdate }
}

/** Mount once under the root layout: starts auto-checks after prefs load. */
export function AppUpdateLayer() {
  const prefs = usePrefsState()
  useEffect(() => {
    if (!prefs.loaded) return
    void checkForUpdate('auto')
    const sub = AppState.addEventListener('change', (status) => {
      if (status === 'active') void checkForUpdate('auto')
    })
    return () => sub.remove()
  }, [prefs.loaded, prefs.prefs.lowData])
  return null
}

// Preview builds only: the screenshot script fakes a newer version on web.
if (Platform.OS === 'web' && PREVIEW) {
  ;(globalThis as unknown as { __solgoUpdate?: (v: RemoteVersion | null) => void }).__solgoUpdate = (update) => {
    state = { ...state, update, checking: false, lastError: null }
    emit()
  }
}
