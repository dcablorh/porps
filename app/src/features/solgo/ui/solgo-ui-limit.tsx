/** Responsible-play UI (spec §19): LimitMeter, locked state, limit picker and feel toggles. Presentational. */
import { Pressable, Text, View } from 'react-native'
import { Toggle } from './solgo-ui-onboarding'

const LIMITS = [500, 1000, 2500]
const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

export function LimitMeter({ used, limit, locked }: { used: number; limit: number; locked: boolean }) {
  const pct = Math.min(1, limit ? used / limit : 0)
  return (
    <View accessible accessibilityLabel={`Daily loss limit: ${fmt(used)} of ${fmt(limit)} PLAY used`}>
      <View className="h-3 overflow-hidden rounded-full border-2 border-ink-black bg-paper-shade">
        <View className="h-full bg-firecracker-red" style={{ width: `${Math.max(pct * 100, used > 0 ? 4 : 0)}%` }} />
      </View>
      <Text
        className={`mt-1 font-mono text-[11px] tracking-[0.04em] ${locked ? 'text-firecracker-red' : 'text-ink-black/70'}`}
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
    <View className="mt-6 w-full max-w-sm rounded-md border-2 border-ink-black bg-bone-white p-[14px]">
      <Text className="mb-2 font-mono text-[11px] tracking-[0.08em] text-ink-black">PLAY SAFE · TODAY</Text>
      <LimitMeter used={used} limit={limit} locked={locked} />
      <Text className="mb-2 mt-4 font-mono text-[11px] tracking-[0.06em] text-ink-black">DAILY LOSS LIMIT · PLAY</Text>
      <View className="flex-row gap-2">
        {LIMITS.map((l) => (
          <Pressable
            key={l}
            onPress={() => onLimit(l)}
            accessibilityRole="radio"
            accessibilityState={{ selected: limit === l }}
            className={`h-11 flex-1 items-center justify-center rounded-full border-2 border-ink-black ${limit === l ? 'bg-ink-black' : 'bg-bone-white'}`}
          >
            <Text
              className={`font-mono text-[13px] font-bold ${limit === l ? 'text-hi-vis-yellow' : 'text-ink-black'}`}
            >
              {fmt(l)}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text className="mt-2 font-mono text-[10px] tracking-[0.04em] text-ink-black/70">
        {pendingRaise
          ? `RAISE TO ${fmt(pendingRaise.value)} TAKES EFFECT ${new Date(pendingRaise.effectiveAt).toUTCString().slice(5, 22).toUpperCase()} ACCRA`
          : 'LOWER = INSTANT · RAISE = AFTER 24H'}
      </Text>
      <Toggle label="Haptics" value={haptics} onChange={onHaptics} />
    </View>
  )
}
