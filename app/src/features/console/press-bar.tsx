/** PressBar (console-spec §5): the one big CALL key on the deck. */
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { hMedium, hWarn } from '../solgo/modes/haptic'
import { useConsoleTheme } from './console-theme'

export interface PressBarProps {
  rect: { x: number; y: number; w: number; h: number }
  label: string
  pill?: string
  disabled?: boolean
  busy?: boolean
  lowData?: boolean
  onPress?: () => void
  a11y?: string
  instant?: boolean
}

export function PressBar({ rect, label, pill, disabled, busy, lowData, onPress, a11y, instant }: PressBarProps) {
  const t = useConsoleTheme().press
  const off = disabled || busy || !onPress
  return (
    <View style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h + 5 }}>
      {!lowData && t.plate && !off ? <View style={[s.plate, { top: t.plateOffset, height: rect.h, backgroundColor: t.plate }]} /> : null}
      <Pressable
        testID="console-press"
        accessibilityRole="button"
        accessibilityLabel={a11y ?? (pill ? `${label}, ${pill}` : label)}
        accessibilityState={{ disabled: !!off, busy: !!busy }}
        onPressIn={() => {
          if (off) return hWarn()
          hMedium()
          if (instant) onPress?.()
        }}
        onPress={off || instant ? undefined : onPress}
        style={({ pressed }) => [
          s.face,
          { height: rect.h, backgroundColor: off ? t.disabledFace : t.face, borderColor: t.border },
          pressed && !off && { transform: [{ translateY: 4 }] },
        ]}
      >
        {t.dome && !lowData && !off ? <View style={[s.dome, { backgroundColor: t.dome }]} /> : null}
        {busy ? <ActivityIndicator color={t.disabledLabel} /> : null}
        <Text numberOfLines={1} adjustsFontSizeToFit style={[s.label, { color: off ? t.disabledLabel : t.label }]}>
          {label}
        </Text>
        {pill ? (
          <View style={[s.pill, { backgroundColor: t.pillBg }]}>
            <Text numberOfLines={1} style={[s.pillText, { color: t.pillText }]}>
              {pill}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  )
}

const s = StyleSheet.create({
  plate: { position: 'absolute', left: 0, right: 0, borderRadius: 26 },
  face: { borderRadius: 26, borderWidth: 3, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 14, overflow: 'hidden' },
  dome: { position: 'absolute', top: 4, left: 24, right: 24, height: 12, borderRadius: 8 },
  label: { fontWeight: '900', fontSize: 24, textTransform: 'uppercase', letterSpacing: -0.3, flexShrink: 1 },
  pill: { borderRadius: 100, paddingHorizontal: 9, paddingVertical: 4, flexShrink: 0, maxWidth: 170 },
  pillText: { fontFamily: 'monospace', fontWeight: '700', fontSize: 11, letterSpacing: 0.6 },
})
