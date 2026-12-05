/**
 * Onboarding 1/3 connect · 2/3 18+ gate + play-money + loss limit · 3/3 how a round works + feel toggles.
 * Frames 01, 02, 01c. Presentational: the container passes connect() and finish().
 */
import { useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { PlayerPrefs } from '../data-access/use-onboarding'
import { Plate } from './porps-ui-primitives'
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
      className="flex-row items-center justify-between border-b border-dashed border-lcd-line py-3"
    >
      <View className="flex-1 pr-3">
        <Text className="font-ui text-[16px] font-extrabold text-lcd-text">{label}</Text>
        {sub ? <Text className="font-mono text-[11px] tracking-[0.04em] text-lcd-dim">{sub}</Text> : null}
      </View>
      <View
        className={`h-8 w-[56px] justify-center rounded-full border-2 border-lcd-line px-0.5 ${value ? 'bg-lcd-blue' : 'bg-lcd-panel2'}`}
      >
        <View
          className={`h-6 w-6 rounded-full ${value ? 'self-end bg-white' : 'self-start bg-lcd-panel'} border-2 border-lcd-line`}
        />
      </View>
    </Pressable>
  )
}

function Press({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <View className="relative mt-6 h-[76px]">
      <View
        className="absolute inset-x-0 top-[5px] h-[72px] rounded-full bg-[#1c1c1c]"
      />
      <Pressable
        disabled={disabled}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        className={`h-[72px] items-center justify-center rounded-full border-2 border-lcd-line active:translate-y-[5px] ${disabled ? 'bg-lcd-panel2' : 'bg-lcd-blue'}`}
      >
        <Text
          className={`font-mono text-[20px] uppercase tracking-[0.04em] ${disabled ? 'text-lcd-dim' : 'text-on-brand'}`}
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
    bg: 'bg-lcd-yellow',
  },
  {
    n: '2',
    title: 'Make the call',
    body: 'Choose a stake. You see the exact payout before you press.',
    bg: 'bg-lcd-green',
  },
  {
    n: '3',
    title: 'Pyth settles it',
    body: 'The oracle price at expiry decides. Credits land on-chain.',
    bg: 'bg-lcd-pink',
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
  // Success path: as soon as the wallet authorizes (we are back in PORPS with an account), move on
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
      className="flex-1 bg-lcd"
      contentContainerClassName="px-5"
      contentContainerStyle={{ paddingTop: Math.max(insets.top, 36) + 8, paddingBottom: insets.bottom + 24 }}
    >
      <View className="mb-4 flex-row items-center gap-4">
        {step > 0 ? (
          <Pressable
            onPress={() => setStep(step - 1)}
            accessibilityRole="button"
            accessibilityLabel="Back"
            className="h-11 w-11 items-center justify-center rounded-full bg-lcd-panel border-2 border-lcd-line border-b-[5px] border-b-[#1c1c1c] active:translate-y-[3px] active:border-b-2"
          >
            <Text className="font-ui text-[18px] font-extrabold text-lcd-text">←</Text>
          </Pressable>
        ) : null}
        <Text className="font-mono text-[12px] tracking-[0.08em] text-lcd-dim">{header}</Text>
      </View>

      {step === 0 ? (
        <View>
          <Text className="font-display text-[46px] uppercase leading-[0.95] text-lcd-text">Call the</Text>
          <Text className="mb-6 font-display text-[46px] uppercase leading-[0.95] text-lcd-blue">
            next tick.
          </Text>
          <Plate>
            <Text className="font-ui text-[16px] text-lcd-text">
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
              Approve PORPS in your wallet. You come back here automatically. No request after 30s? We will let you retry.
            </Text>
          ) : null}
          {connectError && !connected ? (
            <View className="mt-3 rounded-2xl border-2 border-ink-black bg-bubblegum-pink p-3">
              <Text className="font-ui text-[14px] font-extrabold text-ink-black">Wallet didn&apos;t connect</Text>
              <Text className="mt-1 font-mono text-[12px] text-ink-black">{connectError}</Text>
            </View>
          ) : null}
          <Pressable onPress={() => setStep(1)} className="mt-4 items-center" accessibilityRole="button">
            <Text className="font-mono text-[12px] text-lcd-text underline">Look around first</Text>
          </Pressable>
        </View>
      ) : step === 1 ? (
        <View>
          <Text className="mb-4 font-display text-[38px] uppercase leading-[0.95] text-lcd-text">
            Play money. Grown-ups only.
          </Text>
          <View className="rounded-[28px] border-2 border-lcd-line bg-lcd-panel px-5">
            <Toggle label="I'm 18 or older" value={p.adult} onChange={set('adult')} />
            <Toggle
              label="PLAY credits have no cash value"
              sub="DEVNET ONLY · CAN'T BE BOUGHT OR CASHED OUT"
              value={p.playMoneyAck}
              onChange={set('playMoneyAck')}
            />
          </View>
          <Text className="mb-2 mt-5 font-mono text-[11px] tracking-[0.06em] text-lcd-text">
            DAILY LOSS LIMIT · PLAY
          </Text>
          <View className="flex-row gap-2">
            {LIMITS.map((l) => (
              <Pressable
                key={l}
                onPress={() => set('lossLimitPlay')(l)}
                accessibilityRole="radio"
                accessibilityState={{ selected: p.lossLimitPlay === l }}
                className={`h-12 flex-1 items-center justify-center rounded-full border-2 border-lcd-line ${p.lossLimitPlay === l ? 'bg-lcd-yellow' : 'bg-lcd-panel'}`}
              >
                <Text
                  className={`font-mono text-[14px] font-bold ${p.lossLimitPlay === l ? 'text-lcd-ink' : 'text-lcd-text'}`}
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
          <Text className="font-display text-[46px] uppercase leading-[0.95] text-lcd-text">
            Three taps.
          </Text>
          <Text className="mb-5 font-display text-[46px] uppercase leading-[0.95] text-lcd-blue">
            One tick.
          </Text>
          {STEPS.map((s) => (
            <View key={s.n} className="mb-3">
              <Plate>
                <View className="flex-row items-center gap-4">
                  <View
                    className={`h-12 w-12 items-center justify-center rounded-full border-2 border-lcd-line ${s.bg}`}
                  >
                    <Text className="font-display text-[24px] text-lcd-ink">{s.n}</Text>
                  </View>
                  <View className="flex-1">
                    <Text className="font-ui text-[17px] font-extrabold text-lcd-text">{s.title}</Text>
                    <Text className="font-ui text-[14px] text-lcd-dim">{s.body}</Text>
                  </View>
                </View>
              </Plate>
            </View>
          ))}
          <Text className="mb-2 mt-3 font-mono text-[11px] tracking-[0.06em] text-lcd-text">
            YOUR FEEL · CHANGE ANY TIME
          </Text>
          <View className="rounded-[28px] border-2 border-lcd-line bg-lcd-panel px-5">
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
