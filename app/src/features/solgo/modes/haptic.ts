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

// Spec §8 rows 9 / 15 / 16: prefer the Android system effects when present.
export const hDetent = () => safe(android(Haptics.AndroidHaptics?.Segment_Tick, () => Haptics.selectionAsync()))
export const hWinConfirm = () => safe(android(Haptics.AndroidHaptics?.Confirm, () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)))
export const hLossReject = () => safe(android(Haptics.AndroidHaptics?.Reject, () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)))

/**
 * Paired key haptics: a firm "down" on press-in and a lighter "up" on release, so a key feels like it
 * travels and returns. The up uses its own throttle so a quick tap never loses its release click.
 * Android uses the system virtual-key pair (tuned for exactly this); elsewhere it falls back to impacts.
 */
let lastUp = 0
const safeUp = (fn: () => Promise<void>) => {
  if (!hapticsEnabled()) return
  const t = Date.now()
  if (t - lastUp < 40) return
  lastUp = t
  fn().catch(() => {})
}
/** Big PRESS key: heavy, deliberate. */
export const hPressDown = () => safe(android(Haptics.AndroidHaptics?.Virtual_Key, () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)))
export const hPressUp = () => safeUp(android(Haptics.AndroidHaptics?.Virtual_Key_Release, () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)))
/** Small round keys (☰ ♪): a crisp click with a soft return. */
export const hRoundDown = () => safe(android(Haptics.AndroidHaptics?.Keyboard_Press, () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)))
export const hRoundUp = () => safeUp(android(Haptics.AndroidHaptics?.Keyboard_Release, () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)))
/** Grabbing the lever or a knob: a short "contact" pulse before any detent. */
export const hGrab = () => safe(android(Haptics.AndroidHaptics?.Gesture_Start, () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)))
/** Sound key toggled: distinct on/off feel. */
export const hToggle = (on: boolean) => safe(android(on ? Haptics.AndroidHaptics?.Toggle_On : Haptics.AndroidHaptics?.Toggle_Off, () => Haptics.impactAsync(on ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light)))
/** Stake detents get firmer as the stake grows (index 0..4), so the knob "weighs" more at 250. */
export const hStakeDetent = (i: number) =>
  safe(i >= 4 ? () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid) : i >= 2 ? android(Haptics.AndroidHaptics?.Clock_Tick, () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)) : android(Haptics.AndroidHaptics?.Segment_Tick, () => Haptics.selectionAsync()))

/** Bypass the 40ms throttle for the one deliberate follow-up (win shake tail at +140ms). */
export const hHeavyAfter = (ms: number) => {
  setTimeout(() => {
    if (!hapticsEnabled()) return
    last = Date.now()
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {})
  }, ms)
}
