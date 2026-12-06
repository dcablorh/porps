/**
 * First run, two steps: connect, then play-safe + feel.
 *
 * Merged from three: the old 3/3 "how a round works" repeated what the in-console HELP sheet and the first-run tour
 * already say, so it is gone — onboarding now only covers what the player *must* do and must consent to. The feel
 * toggles moved into step 2, next to the other one-time choices.
 */
import { useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CARD_SHADOW } from '../../theme/pop-theme'
import type { PlayerPrefs } from '../data-access/use-onboarding'
import { describeWalletError } from '../data-access/wallet-errors'

/** One switch row. Used by onboarding, play-settings and the You screen — there is only one implementation. */
export function Toggle({
  label,
  sub,
  value,
  onChange,
  onPress,
}: {
  label: string
  sub?: string
  value: boolean
  onChange?: (v: boolean) => void
  onPress?: () => void
}) {
  const fire = () => (onPress ? onPress() : onChange?.(!value))
  return (
    <Pressable
      onPress={fire}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      className="flex-row items-center justify-between py-3.5"
    >
      <View className="flex-1 pr-3">
        <Text className="font-ui text-[15px] text-lcd-text">{label}</Text>
        {sub ? <Text className="mt-0.5 font-body text-[11px] uppercase tracking-[0.04em] text-lcd-dim">{sub}</Text> : null}
      </View>
      <View
        className={`h-[30px] w-[52px] justify-center rounded-full px-[3px] ${
          value ? 'items-end bg-lcd-yellow' : 'items-start bg-lcd-panel2'
        }`}
      >
        <View className="h-6 w-6 rounded-full bg-white" />
      </View>
    </Pressable>
  )
}

/** The one primary action. Highlighter Yellow pill; disabled falls back to recessed paper. */
function Press({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      className={`mt-4 h-[60px] items-center justify-center rounded-full active:opacity-85 ${
        disabled ? 'bg-lcd-panel2' : 'bg-lcd-yellow'
      }`}
    >
      <Text className={`font-ui text-[17px] ${disabled ? 'text-lcd-dim' : 'text-lcd-ink'}`}>{label}</Text>
    </Pressable>
  )
}

const LIMITS = [500, 1000, 2500]

export function OnboardingView({
  initial,
  connected,
  onConnect,
  onFinish,
}: {
  initial: PlayerPrefs
  connected: boolean
  onConnect: () => Promise<void>
  onFinish: (p: PlayerPrefs) => void
}) {
  const insets = useSafeAreaInsets()
  const [step, setStep] = useState(0)
  const [connecting, setConnecting] = useState(false)
  const [connectError, setConnectError] = useState<string | null>(null)
  // Success path: as soon as the wallet authorizes, move on by itself, whichever path delivered the account.
  const wasConnected = useRef(connected)
  useEffect(() => {
    if (connected && !wasConnected.current && step === 0) {
      setConnecting(false)
      setConnectError(null)
      setStep(1)
    }
    wasConnected.current = connected
  }, [connected, step])

  const runConnect = () => {
    if (connecting) return
    setConnecting(true)
    setConnectError(null)
    onConnect()
      .then(() => {
        setConnectError(null)
        setStep(1)
      })
      .catch((e) => setConnectError(describeWalletError(e)))
      .finally(() => setConnecting(false))
  }

  const [p, setP] = useState(initial)
  const set = (k: keyof PlayerPrefs) => (v: boolean | number) => setP((x) => ({ ...x, [k]: v }))
  const header = ['1 / 2 · Connect', '2 / 2 · Play safe'][step]

  return (
    <ScrollView
      className="flex-1 bg-lcd"
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingTop: Math.max(insets.top, 36) + 8, paddingBottom: insets.bottom + 24 }}
    >
      <View className="mb-5 flex-row items-center gap-3">
        {step > 0 ? (
          <Pressable
            onPress={() => setStep(step - 1)}
            accessibilityRole="button"
            accessibilityLabel="Back"
            className="h-10 w-10 items-center justify-center rounded-full bg-lcd-panel"
            style={CARD_SHADOW}
          >
            <Text className="font-ui text-[16px] text-lcd-text">←</Text>
          </Pressable>
        ) : null}
        <View className="rounded-full bg-lcd-panel2 px-3 py-1.5">
          <Text className="font-mono text-[10px] uppercase tracking-[0.09em] text-lcd-dim">{header}</Text>
        </View>
      </View>

      {step === 0 ? (
        <View>
          {/* The first screen: one plate, one statement, the pill pair. */}
          <View className="rounded-[32px] bg-lcd-mint p-6">
            <Text className="font-display text-[52px] leading-[0.92] text-lcd-text">Call the</Text>
            <Text className="font-display text-[52px] leading-[0.92] text-lcd-orange">next tick.</Text>
            <Text className="mt-4 font-body text-[14px] leading-snug text-lcd-dim">
              30 seconds to 15 minutes on the price of SOL. You see the payout before you press.
            </Text>
          </View>
          <Press
            label={
              connected ? 'Connected ✓  Next' : connecting ? 'Waiting for wallet…' : connectError ? 'Retry connect' : 'Connect wallet'
            }
            disabled={connecting}
            onPress={() => (connected ? setStep(1) : runConnect())}
          />
          {connecting ? (
            <Text className="mt-3 text-center font-body text-[11px] leading-snug text-lcd-dim">
              Approve PORPS in your wallet (Seed Vault on Seeker). You come back here automatically.
            </Text>
          ) : null}
          {connectError && !connected ? (
            <View className="mt-3 rounded-[20px] bg-lcd-pink p-3.5">
              <Text className="font-ui text-[13px] text-lcd-text">Wallet didn&apos;t connect</Text>
              <Text className="mt-1 font-body text-[11px] leading-snug text-lcd-text">{connectError}</Text>
            </View>
          ) : null}
          <Pressable onPress={() => setStep(1)} className="mt-4 items-center" accessibilityRole="button">
            <Text className="font-body text-[12px] text-lcd-dim underline">Look around first</Text>
          </Pressable>
        </View>
      ) : (
        <View>
          <Text className="font-display text-[40px] leading-[0.95] text-lcd-text">Play money.</Text>
          <Text className="mb-5 font-display text-[40px] leading-[0.95] text-lcd-orange">Grown-ups only.</Text>

          <View className="rounded-[28px] bg-lcd-panel px-5" style={CARD_SHADOW}>
            <Toggle label="I'm 18 or older" value={p.adult} onChange={set('adult')} />
            <View className="h-px bg-lcd-line" />
            <Toggle
              label="PLAY credits have no cash value"
              sub="Devnet only · can't be bought or cashed out"
              value={p.playMoneyAck}
              onChange={set('playMoneyAck')}
            />
          </View>

          <Text className="mb-2 mt-5 font-mono text-[10px] uppercase tracking-[0.09em] text-lcd-dim">
            Daily loss limit
          </Text>
          <View className="flex-row gap-2">
            {LIMITS.map((l) => (
              <Pressable
                key={l}
                onPress={() => set('lossLimitPlay')(l)}
                accessibilityRole="radio"
                accessibilityState={{ selected: p.lossLimitPlay === l }}
                className={`h-12 flex-1 items-center justify-center rounded-full ${
                  p.lossLimitPlay === l ? 'bg-lcd-yellow' : 'bg-lcd-panel2'
                }`}
              >
                <Text
                  className={`font-display text-[19px] leading-none ${
                    p.lossLimitPlay === l ? 'text-lcd-ink' : 'text-lcd-dim'
                  }`}
                >
                  {l.toLocaleString('en-US')}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Feel toggles: one-time choices, so they live here instead of in a separate tour step. */}
          <Text className="mb-1 mt-5 font-mono text-[10px] uppercase tracking-[0.09em] text-lcd-dim">
            Your feel · change any time
          </Text>
          <View className="rounded-[28px] bg-lcd-panel px-5" style={CARD_SHADOW}>
            <Toggle label="Low-data mode" sub="Good on mobile data" value={p.lowData} onChange={set('lowData')} />
            <View className="h-px bg-lcd-line" />
            <Toggle label="Haptics" value={p.haptics} onChange={set('haptics')} />
            <View className="h-px bg-lcd-line" />
            <Toggle label="Sounds" value={p.sounds} onChange={set('sounds')} />
          </View>

          <Press label="Deal me in" disabled={!p.adult || !p.playMoneyAck} onPress={() => onFinish(p)} />
          <Text className="mt-3 text-center font-body text-[11px] leading-snug text-lcd-dim">
            How a round works is one tap away inside the game — press <Text className="text-lcd-text">? Help</Text>.
          </Text>
        </View>
      )}
    </ScrollView>
  )
}
