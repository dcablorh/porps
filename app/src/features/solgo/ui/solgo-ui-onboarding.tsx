/**
 * Onboarding 1/3 connect · 2/3 18+ gate + play-money + loss limit · 3/3 how a round works + feel toggles.
 * Frames 01, 02, 01c. Presentational: the container passes connect() and finish().
 */
import { useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { PlayerPrefs } from '../data-access/use-onboarding'
import { Plate } from './solgo-ui-primitives'
import { describeWalletError } from '../data-access/wallet-errors'

export function Toggle({
  label,
  sub,
  value,
  onChange,
}: {
  label: string
  sub?: string
  value: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      className="flex-row items-center justify-between border-b-[1.5px] border-dashed border-ink-black/25 py-3"
    >
      <View className="flex-1 pr-3">
        <Text className="font-ui text-[16px] font-extrabold text-ink-black">{label}</Text>
        {sub ? <Text className="font-mono text-[11px] tracking-[0.04em] text-ink-black/60">{sub}</Text> : null}
      </View>
      <View
        className={`h-8 w-[52px] justify-center rounded-full border-2 border-ink-black px-0.5 ${value ? 'bg-hi-vis-yellow' : 'bg-paper-shade'}`}
      >
        <View
          className={`h-6 w-6 rounded-full border-2 border-ink-black ${value ? 'self-end bg-ink-black' : 'self-start bg-bone-white'}`}
        />
      </View>
    </Pressable>
  )
}

function Press({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <View className="relative mt-6 h-[76px]">
      <View
        className={`absolute inset-x-0 top-[6px] h-[76px] rounded-full ${disabled ? 'bg-ink-black/50' : 'bg-ink-black'}`}
      />
      <Pressable
        disabled={disabled}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        className={`h-[76px] items-center justify-center rounded-full border-[3px] border-ink-black ${disabled ? 'bg-lilac-shadow' : 'bg-hi-vis-yellow'}`}
      >
        <Text
          className={`font-display text-[28px] font-black uppercase ${disabled ? 'text-bone-white/70' : 'text-ink-black'}`}
        >
          {label}
        </Text>
      </Pressable>
    </View>
  )
}

const STEPS = [
  {
    n: '1',
    title: 'Pick a game & a clock',
    body: 'Up/Down, Range, Lucky, Moonshot. 30 seconds to 15 minutes.',
    bg: 'bg-hi-vis-yellow',
  },
  {
    n: '2',
    title: 'Make the call',
    body: 'Choose a stake. You see the exact payout before you press.',
    bg: 'bg-matcha-cream',
  },
  {
    n: '3',
    title: 'Pyth settles it',
    body: 'The oracle price at expiry decides. Credits land on-chain.',
    bg: 'bg-bubblegum-pink',
  },
]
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
  // Success path: as soon as the wallet authorizes (we are back in SOLGO with an account), move on
  // to step 2 by itself, whichever path delivered the account.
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
  const header = ['1 / 3 · CONNECT', '2 / 3 · PLAY SAFE', '3 / 3 · HOW A ROUND WORKS'][step]
  return (
    <ScrollView
      className="flex-1 bg-dusk-violet"
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingTop: Math.max(insets.top, 36) + 8, paddingBottom: insets.bottom + 24 }}
    >
      <View className="mb-4 flex-row items-center gap-4">
        {step > 0 ? (
          <Pressable
            onPress={() => setStep(step - 1)}
            accessibilityRole="button"
            accessibilityLabel="Back"
            className="h-11 w-11 items-center justify-center rounded-full border-2 border-ink-black bg-bone-white"
          >
            <Text className="font-ui text-[18px] font-extrabold text-ink-black">←</Text>
          </Pressable>
        ) : null}
        <Text className="font-mono text-[12px] tracking-[0.08em] text-ink-black">{header}</Text>
      </View>

      {step === 0 ? (
        <View>
          <Text className="font-display text-[52px] font-black uppercase leading-[0.9] text-ink-black">Call the</Text>
          <Text className="mb-6 font-display text-[52px] font-black uppercase leading-[0.9] text-hi-vis-yellow">
            next tick.
          </Text>
          <Plate>
            <Text className="font-ui text-[16px] text-ink-black">
              Connect your Solana wallet (Seed Vault on Seeker). Set it to Devnet. Network fees are on us.
            </Text>
          </Plate>
          <Press
            label={connected ? 'Connected ✓ Next' : connecting ? 'Waiting for wallet…' : connectError ? 'Retry connect' : 'Connect wallet'}
            disabled={connecting}
            onPress={() => (connected ? setStep(1) : runConnect())}
          />
          {connecting ? (
            <Text className="mt-3 text-center font-mono text-[12px] text-ink-black">
              Approve SOLGO in your wallet. You come back here automatically. No request after 30s? We will let you retry.
            </Text>
          ) : null}
          {connectError && !connected ? (
            <View className="mt-3 rounded-2xl border-2 border-ink-black bg-bubblegum-pink p-3">
              <Text className="font-ui text-[14px] font-extrabold text-ink-black">Wallet didn&apos;t connect</Text>
              <Text className="mt-1 font-mono text-[12px] text-ink-black">{connectError}</Text>
            </View>
          ) : null}
          <Pressable onPress={() => setStep(1)} className="mt-4 items-center" accessibilityRole="button">
            <Text className="font-mono text-[12px] text-ink-black underline">Look around first</Text>
          </Pressable>
        </View>
      ) : step === 1 ? (
        <View>
          <Text className="mb-4 font-display text-[44px] font-black uppercase leading-[0.9] text-ink-black">
            Play money. Grown-ups only.
          </Text>
          <View className="rounded-md border-2 border-ink-black bg-bone-white px-[14px]">
            <Toggle label="I'm 18 or older" value={p.adult} onChange={set('adult')} />
            <Toggle
              label="PLAY credits have no cash value"
              sub="DEVNET ONLY · CAN'T BE BOUGHT OR CASHED OUT"
              value={p.playMoneyAck}
              onChange={set('playMoneyAck')}
            />
          </View>
          <Text className="mb-2 mt-5 font-mono text-[11px] tracking-[0.06em] text-ink-black">
            DAILY LOSS LIMIT · PLAY
          </Text>
          <View className="flex-row gap-2">
            {LIMITS.map((l) => (
              <Pressable
                key={l}
                onPress={() => set('lossLimitPlay')(l)}
                accessibilityRole="radio"
                accessibilityState={{ selected: p.lossLimitPlay === l }}
                className={`h-12 flex-1 items-center justify-center rounded-full border-2 border-ink-black ${p.lossLimitPlay === l ? 'bg-ink-black' : 'bg-bone-white'}`}
              >
                <Text
                  className={`font-mono text-[14px] font-bold ${p.lossLimitPlay === l ? 'text-hi-vis-yellow' : 'text-ink-black'}`}
                >
                  {l.toLocaleString('en-US')}
                </Text>
              </Pressable>
            ))}
          </View>
          <Press label="Deal me in" disabled={!p.adult || !p.playMoneyAck} onPress={() => setStep(2)} />
        </View>
      ) : (
        <View>
          <Text className="font-display text-[52px] font-black uppercase leading-[0.9] text-ink-black">
            Three taps.
          </Text>
          <Text className="mb-5 font-display text-[52px] font-black uppercase leading-[0.9] text-hi-vis-yellow">
            One tick.
          </Text>
          {STEPS.map((s) => (
            <View key={s.n} className="mb-3">
              <Plate>
                <View className="flex-row items-center gap-4">
                  <View
                    className={`h-12 w-12 items-center justify-center rounded-full border-2 border-ink-black ${s.bg}`}
                  >
                    <Text className="font-display text-[24px] font-black text-ink-black">{s.n}</Text>
                  </View>
                  <View className="flex-1">
                    <Text className="font-ui text-[17px] font-extrabold text-ink-black">{s.title}</Text>
                    <Text className="font-ui text-[14px] text-ink-black/70">{s.body}</Text>
                  </View>
                </View>
              </Plate>
            </View>
          ))}
          <Text className="mb-2 mt-3 font-mono text-[11px] tracking-[0.06em] text-ink-black">
            YOUR FEEL · CHANGE ANY TIME
          </Text>
          <View className="rounded-md border-2 border-ink-black bg-bone-white px-[14px]">
            <Toggle label="Low-data mode" sub="GOOD ON MOBILE DATA" value={p.lowData} onChange={set('lowData')} />
            <Toggle label="Haptics" value={p.haptics} onChange={set('haptics')} />
            <Toggle label="Sounds" value={p.sounds} onChange={set('sounds')} />
          </View>
          <Press label="Start calling" onPress={() => onFinish(p)} />
        </View>
      )}
    </ScrollView>
  )
}
