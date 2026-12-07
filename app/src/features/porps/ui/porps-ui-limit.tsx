/** Responsible-play UI: limit meter, locked state, limit picker and feel toggles. Presentational. */
import { Pressable, Text, View } from 'react-native'
import { CARD_SHADOW } from '../../theme/pop-theme'
import { Toggle } from './porps-ui-onboarding'

const LIMITS = [500, 1000, 2500]
const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

/** A thin hairline track; the fill is the only red bar in the app, because it is the only loss meter. */
export function LimitMeter({ used, limit, locked }: { used: number; limit: number; locked: boolean }) {
  const pct = Math.min(1, limit ? used / limit : 0)
  return (
    <View accessible accessibilityLabel={`Daily loss limit: ${fmt(used)} of ${fmt(limit)} PLAY used`}>
      <View className="h-2.5 overflow-hidden rounded-full bg-lcd-panel2">
        <View
          className="h-full rounded-full bg-lcd-red"
          style={{ width: `${Math.max(pct * 100, used > 0 ? 4 : 0)}%` }}
        />
      </View>
      <View className="mt-2 flex-row items-baseline justify-between">
        <Text className="font-mono text-[10px] uppercase tracking-[0.08em] text-lcd-dim">
          {locked ? 'Limit reached' : 'Used today'}
        </Text>
        <Text className={`font-display text-[20px] leading-none ${locked ? 'text-lcd-red' : 'text-lcd-text'}`}>
          {locked ? 'LOCKED' : `−${fmt(used)}`}
        </Text>
      </View>
    </View>
  )
}

export function PlaySettingsCard({
  used,
  limit,
  locked,
  pendingRaise,
  haptics,
  onLimit,
  onHaptics,
}: {
  used: number
  limit: number
  locked: boolean
  pendingRaise?: { value: number; effectiveAt: number }
  haptics: boolean
  onLimit: (v: number) => void
  onHaptics: (v: boolean) => void
}) {
  return (
    <View className="mt-6 w-full max-w-sm rounded-[28px] bg-lcd-panel p-5" style={CARD_SHADOW}>
      <Text className="font-mono text-[10px] uppercase tracking-[0.09em] text-lcd-dim">Play safe · today</Text>
      <View className="mt-3">
        <LimitMeter used={used} limit={limit} locked={locked} />
      </View>

      <Text className="mb-2 mt-5 font-mono text-[10px] uppercase tracking-[0.09em] text-lcd-dim">
        Daily loss limit
      </Text>
      <View className="flex-row gap-2">
        {LIMITS.map((l) => (
          <Pressable
            key={l}
            onPress={() => onLimit(l)}
            accessibilityRole="radio"
            accessibilityState={{ selected: limit === l }}
            className={`h-11 flex-1 items-center justify-center rounded-full ${
              limit === l ? 'bg-lcd-yellow' : 'bg-lcd-panel2'
            }`}
          >
            <Text className={`font-display text-[19px] leading-none ${limit === l ? 'text-lcd-ink' : 'text-lcd-dim'}`}>
              {fmt(l)}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text className="mt-2.5 font-body text-[10px] leading-snug text-lcd-dim">
        {pendingRaise
          ? `Raising to ${fmt(pendingRaise.value)} takes effect ${new Date(pendingRaise.effectiveAt).toUTCString().slice(5, 22)} Accra`
          : 'Lower is instant · a raise waits 24h'}
      </Text>

      <View className="mt-1">
        <Toggle label="Haptics" value={haptics} onChange={onHaptics} />
      </View>
    </View>
  )
}
