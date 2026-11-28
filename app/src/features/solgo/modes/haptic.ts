import * as Haptics from 'expo-haptics'

const safe = (fn: () => Promise<void>) => {
  fn().catch(() => {})
}
export const hSelect = () => safe(() => Haptics.selectionAsync())
export const hMedium = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium))
export const hHeavy = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy))
export const hLight = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light))
export const hSuccess = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))
export const hWarn = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning))
