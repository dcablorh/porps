import * as Haptics from 'expo-haptics'
import { hapticsEnabled } from '../data-access/player-prefs'

// Respects the Haptics toggle (onboarding 3/3, Settings): off means silent everywhere.
const safe = (fn: () => Promise<void>) => {
  if (!hapticsEnabled()) return
  fn().catch(() => {})
}
export const hSelect = () => safe(() => Haptics.selectionAsync())
export const hMedium = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium))
export const hHeavy = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy))
export const hLight = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light))
export const hSuccess = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))
export const hWarn = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning))
