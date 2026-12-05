/** Responsible-play UI (spec §19): LimitMeter, locked state, limit picker and feel toggles. Presentational. */
import { Pressable, Text, View } from 'react-native'
import { Toggle } from './porps-ui-onboarding'

const LIMITS = [500, 1000, 2500]
const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

export function LimitMeter({ used, limit, locked }: { used: number; limit: number; locked: boolean }) {
  const pct = Math.min(1, limit ? used / limit : 0)
  return (
    <View accessible accessibilityLabel={`Daily loss limit: ${fmt(used)} of ${fmt(limit)} PLAY used`}>
      <View className="h-4 overflow-hidden rounded-full border-2 border-lcd-line bg-lcd-panel2">
        <View className="h-full bg-lcd-red" style={{ width: `${Math.max(pct * 100, used > 0 ? 4 : 0)}%` }} />
      </View>
      <Text
        className={`mt-1 font-mono text-[11px] tracking-[0.04em] ${locked ? 'text-lcd-red' : 'text-lcd-dim'}`}
      >
        {locked ? 'LIMIT REACHED' : `−${fmt(used)} OF ${fmt(limit)} PLAY`}
      </Text>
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
    <View className="mt-6 w-full max-w-sm rounded-[28px] border-2 border-lcd-line bg-lcd-panel p-6">
      <Text className="mb-2 font-mono text-[11px] tracking-[0.08em] text-lcd-dim">PLAY SAFE · TODAY</Text>
      <LimitMeter used={used} limit={limit} locked={locked} />
      <Text className="mb-2 mt-4 font-mono text-[11px] tracking-[0.06em] text-lcd-dim">DAILY LOSS LIMIT · PLAY</Text>
      <View className="flex-row gap-2">
        {LIMITS.map((l) => (
          <Pressable
            key={l}
            onPress={() => onLimit(l)}
            accessibilityRole="radio"
            accessibilityState={{ selected: limit === l }}
            className={`h-11 flex-1 items-center justify-center rounded-full border-2 border-lcd-line ${limit === l ? 'bg-lcd-yellow' : 'bg-lcd-panel2'}`}
          >
            <Text
              className={`font-mono text-[13px] font-bold ${limit === l ? 'text-lcd-ink' : 'text-lcd-text'}`}
            >
              {fmt(l)}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text className="mt-2 font-mono text-[10px] tracking-[0.04em] text-lcd-dim">
        {pendingRaise
          ? `RAISE TO ${fmt(pendingRaise.value)} TAKES EFFECT ${new Date(pendingRaise.effectiveAt).toUTCString().slice(5, 22).toUpperCase()} ACCRA`
          : 'LOWER = INSTANT · RAISE = AFTER 24H'}
      </Text>
      <Toggle label="Haptics" value={haptics} onChange={onHaptics} />
    </View>
  )
}
