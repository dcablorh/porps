import { Platform } from 'react-native'
import * as Haptics from 'expo-haptics'
import { hapticsEnabled } from '../data-access/player-prefs'

// One place for the haptic toggle and throttling (console-spec §8): fire-and-forget, calls
// closer than 40ms are dropped so fast scrubs never queue buzzes. Off means silent everywhere.
let last = 0
const safe = (fn: () => Promise<void>) => {
  if (!hapticsEnabled()) return
  const t = Date.now()
  if (t - last < 40) return
  last = t
  fn().catch(() => {})
}
/** Crisper clicks on Android where expo-haptics has performAndroidHapticsAsync (spec §8.1); falls back to the impact table. */
const android = (type: Haptics.AndroidHaptics | undefined, fallback: () => Promise<void>) => () =>
  Platform.OS === 'android' && type !== undefined && typeof Haptics.performAndroidHapticsAsync === 'function'
    ? Haptics.performAndroidHapticsAsync(type).catch(fallback)
    : fallback()

export const hSelect = () => safe(() => Haptics.selectionAsync())
export const hMedium = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium))
export const hHeavy = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy))
export const hLight = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light))
export const hSoft = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft))
export const hRigid = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid))
export const hSuccess = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))
export const hWarn = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning))

// Spec §8 rows 1 / 9 / 15 / 16: prefer the Android system effects when present.
export const hKeyMedium = () => safe(android(Haptics.AndroidHaptics?.Keyboard_Tap, () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)))
export const hKeyLight = () => safe(android(Haptics.AndroidHaptics?.Keyboard_Tap, () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)))
export const hDetent = () => safe(android(Haptics.AndroidHaptics?.Segment_Tick, () => Haptics.selectionAsync()))
export const hWinConfirm = () => safe(android(Haptics.AndroidHaptics?.Confirm, () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)))
export const hLossReject = () => safe(android(Haptics.AndroidHaptics?.Reject, () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)))

/** Bypass the 40ms throttle for the one deliberate follow-up (win shake tail at +140ms). */
export const hHeavyAfter = (ms: number) => {
  setTimeout(() => {
    if (!hapticsEnabled()) return
    last = Date.now()
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {})
  }, ms)
}
