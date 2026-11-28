/**
 * Desktop-web landing for SOLGO. Wallet signing uses the Solana Mobile Wallet Adapter, which only exists on
 * Android (Seeker / Saga / any Android with a Solana wallet), so the web build is read-only on purpose:
 * live Pyth price, relayer + keeper status, the Ghana leaderboard, how a round works, and a clear
 * "open on Android" call to action. No fake connect button.
 */
import { Linking, Pressable, ScrollView, Text, View } from 'react-native'
import { RELAYER_URL } from '../data-access/relayer'
import { useQuery } from '@tanstack/react-query'
import { usePythPrice } from '../data-access/use-pyth-price'
import { useWebLeaderboard } from '../data-access/use-web-leaderboard'
import { formatPlay } from '../modes/units'
import { DigitRoll } from '../ui/solgo-ui-motion'
import { Plate, Tag } from '../ui/solgo-ui-primitives'
import { Skeleton } from '../ui/solgo-ui-states'

const APK_URL = process.env.EXPO_PUBLIC_APK_URL
const REPO_URL = process.env.EXPO_PUBLIC_REPO_URL
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`

const STEPS = [
  ['1', 'Pick a game & a clock', 'Up/Down, Range, Lucky, Moonshot. 30 seconds to 15 minutes.', 'bg-hi-vis-yellow'],
  ['2', 'Make the call', 'Choose a stake. You see the exact payout before you press.', 'bg-matcha-cream'],
  [
    '3',
    'Pyth settles it',
    'The oracle price at expiry decides. A keeper settles for you; credits land on-chain.',
    'bg-bubblegum-pink',
  ],
] as const

function useRelayerStatus() {
  return useQuery({
    queryKey: ['relayer-health'],
    enabled: !!RELAYER_URL,
    refetchInterval: 15_000,
    retry: false,
    queryFn: async () => {
      const r = await fetch(`${RELAYER_URL}/health`)
      if (!r.ok) throw new Error(String(r.status))
      return (await r.json()) as { ok: boolean; keeper: { running: boolean }; sponsored: number }
    },
  })
}

function Press({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      className="items-center rounded-full border-[3px] border-ink-black bg-hi-vis-yellow px-6 py-4"
    >
      <Text className="font-display text-[22px] font-black uppercase text-ink-black">{label}</Text>
    </Pressable>
  )
}

export function SolgoWebHome() {
  const price = usePythPrice()
  const board = useWebLeaderboard()
  const relayer = useRelayerStatus()
  const rows = board.data?.rows.slice(0, 10) ?? []
  const live = price.data?.price

  return (
    <ScrollView className="flex-1 bg-dusk-violet" contentContainerClassName="items-center px-4 py-10">
      <View className="w-full max-w-[560px]">
        <Tag>SOLGO · SOLANA DEVNET · PLAY CREDITS</Tag>
        <Text className="mt-2 font-display text-[64px] font-black uppercase leading-[0.9] text-ink-black">
          Call the
        </Text>
        <Text className="mb-6 font-display text-[64px] font-black uppercase leading-[0.9] text-hi-vis-yellow">
          next tick.
        </Text>

        <View className="mb-6 items-start">
          <Tag dark>{price.isError ? 'PRICE FEED OFFLINE' : 'SOL/USD · PYTH · LIVE'}</Tag>
          {price.isLoading ? (
            <Skeleton className="mt-2 h-[62px] w-56" />
          ) : (
            <DigitRoll
              value={live ? `$${live.toFixed(2)}` : '···'}
              className="font-display text-[72px] font-black leading-[0.85] text-hi-vis-yellow"
            />
          )}
        </View>

        <Plate>
          <Text className="font-display text-[26px] font-black uppercase text-ink-black">Open on Seeker / Android</Text>
          <Text className="mb-4 mt-2 font-ui text-[15px] text-ink-black/80">
            SOLGO signs with the Solana Mobile Wallet Adapter, which lives on Android. Desktop browsers can watch the
            market and the ranks, but placing a call needs the app on a Seeker or any Android phone with a Solana wallet
            set to Devnet. Network fees are sponsored.
          </Text>
          {APK_URL ? <Press label="Get the Android build" onPress={() => Linking.openURL(APK_URL)} /> : null}
          {REPO_URL ? (
            <Pressable onPress={() => Linking.openURL(REPO_URL)} accessibilityRole="link" className="mt-3 items-center">
              <Text className="font-mono text-[12px] text-ink-black underline">View the source</Text>
            </Pressable>
          ) : null}
        </Plate>

        {RELAYER_URL ? (
          <View className="mt-4 flex-row items-center gap-2" accessibilityRole="text">
            <View
              className={`h-3 w-3 rounded-full border-2 border-ink-black ${relayer.data?.keeper.running ? 'bg-matcha-cream' : 'bg-lilac-shadow'}`}
            />
            <Text className="font-mono text-[12px] tracking-[0.04em] text-ink-black">
              {relayer.data
                ? `GASLESS RELAYER + KEEPER ONLINE · FEES SPONSORED · AUTO-SETTLE ON`
                : relayer.isLoading
                  ? 'CHECKING RELAYER…'
                  : 'RELAYER OFFLINE · APP FALLS BACK TO PAYING FEES'}
            </Text>
          </View>
        ) : null}

        <Text className="mb-2 mt-8 font-mono text-[12px] tracking-[0.08em] text-ink-black">HOW A ROUND WORKS</Text>
        {STEPS.map(([n, t, b, bg]) => (
          <View key={n} className="mb-3">
            <Plate>
              <View className="flex-row items-center gap-4">
                <View className={`h-12 w-12 items-center justify-center rounded-full border-2 border-ink-black ${bg}`}>
                  <Text className="font-display text-[24px] font-black text-ink-black">{n}</Text>
                </View>
                <View className="flex-1">
                  <Text className="font-ui text-[17px] font-extrabold text-ink-black">{t}</Text>
                  <Text className="font-ui text-[14px] text-ink-black/70">{b}</Text>
                </View>
              </View>
            </Plate>
          </View>
        ))}

        <Text className="mb-2 mt-6 font-mono text-[12px] tracking-[0.08em] text-ink-black">
          🇬🇭 GHANA SEASON · TOP 10 · NET PLAY
        </Text>
        <View className="rounded-md border-2 border-ink-black bg-bone-white px-[14px] py-1">
          {board.isLoading ? (
            <Text className="p-4 font-mono text-[12px] text-ink-black">READING THE LEDGER…</Text>
          ) : board.isError ? (
            <Text className="p-4 font-mono text-[12px] text-ink-black">
              RANKS UNAVAILABLE RIGHT NOW. TRY AGAIN SOON.
            </Text>
          ) : rows.length === 0 ? (
            <Text className="p-4 font-mono text-[12px] text-ink-black">NO SETTLED ROUNDS YET THIS SEASON.</Text>
          ) : (
            rows.map((r, i) => (
              <View
                key={r.wallet}
                className="flex-row items-center gap-3 border-t-[1.5px] border-dashed border-ink-black/25 py-2.5"
              >
                <Text className="w-8 font-display text-[22px] font-black text-ink-black">{i + 1}</Text>
                <View className="flex-1">
                  <Text className="font-mono text-[14px] font-extrabold text-ink-black">{short(r.wallet)}</Text>
                  <Text className="font-mono text-[11px] text-ink-black/60">
                    {r.rounds} ROUND{r.rounds === 1 ? '' : 'S'} · {r.rounds ? Math.round((r.wins / r.rounds) * 100) : 0}
                    % WON
                  </Text>
                </View>
                <Text
                  className={`font-display text-[20px] font-black ${r.netLamports < 0n ? 'text-magenta-punch' : 'text-ink-black'}`}
                >
                  {formatPlay(r.netLamports, true)}
                </Text>
              </View>
            ))
          )}
        </View>

        <Text className="mt-8 text-center font-mono text-[11px] tracking-[0.05em] text-ink-black/70">
          PLAY CREDITS ON SOLANA DEVNET · NO CASH VALUE · 18+
        </Text>
      </View>
    </ScrollView>
  )
}
