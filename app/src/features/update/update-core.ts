/**
 * In-app update check against https://solgo-web.vercel.app/version.json.
 * Compare versionCode only; versionName is for display. No React / RN imports, so a script can test it.
 */
export const UPDATE_MANIFEST_URL = 'https://solgo-web.vercel.app/version.json'

export interface RemoteVersion {
  versionCode: number
  versionName: string
  apk: string
  notes?: string
}

export function isAllowedApkUrl(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') return false
    return u.pathname.toLowerCase().endsWith('.apk')
  } catch {
    return false
  }
}

export function parseRemoteVersion(data: unknown): RemoteVersion | null {
  if (!data || typeof data !== 'object') return null
  const o = data as Record<string, unknown>
  const versionCode = typeof o.versionCode === 'number' ? o.versionCode : Number(o.versionCode)
  const versionName = typeof o.versionName === 'string' ? o.versionName.trim() : ''
  const apk = typeof o.apk === 'string' ? o.apk.trim() : ''
  if (!Number.isInteger(versionCode) || versionCode < 1 || !versionName || !isAllowedApkUrl(apk)) return null
  const notes = typeof o.notes === 'string' && o.notes.trim() ? o.notes.trim() : undefined
  return { versionCode, versionName, apk, notes }
}

export function isNewer(remote: RemoteVersion, installedCode: number): boolean {
  return remote.versionCode > installedCode
}

export const AUTO_CHECK_THROTTLE_MS = 10 * 60 * 1000
export const FETCH_TIMEOUT_MS = 8_000

export async function fetchRemoteVersion(url = UPDATE_MANIFEST_URL, now = Date.now()): Promise<RemoteVersion | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
  try {
    const sep = url.includes('?') ? '&' : '?'
    const res = await fetch(`${url}${sep}t=${now}`, {
      signal: ctrl.signal,
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
    })
    if (!res.ok) return null
    return parseRemoteVersion(await res.json())
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
