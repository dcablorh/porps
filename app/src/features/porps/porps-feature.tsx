import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { findPositionPda } from '@project/anchor'
import { FEATURES } from '../../config/features'
import { hMedium, hSelect } from './modes/haptic'
import { errorReason } from './data-access/error-reason'
import { PorpsCurrentRound, type RoundTicket } from './porps-current-round'
import { Banner, Skeleton, TxFailedSheet, WalletRejectedSheet } from './ui/porps-ui-states'
import { DigitRoll } from './ui/porps-ui-motion'
import { useLossLimit } from './data-access/loss-limit'
import { usePlayerWallet as useMobileWallet } from '../session/use-player-wallet'
import { useBalanceQuery } from '../account/data-access/use-balance-query'
import { usePythPrice } from './data-access/use-pyth-price'
import { MODE_RANGE, MODE_UPDOWN, usePorpsProgram } from './data-access/use-porps-program'
import { rangeBounds, rangeMultiplier, UPDOWN_MULTIPLIER, upDownStrike } from './data-access/pricing'
import { formatPlay, playToLamports } from './data-access/play-units'
import { RELAYER_URL } from './data-access/relayer'
import { ModeGrid } from './ui/porps-ui-mode-grid'
import { Tag } from './ui/porps-ui-primitives'
import { reportWalletError } from './data-access/wallet-errors'
import { connectWithTimeout } from './data-access/wallet-request'
import { CARD_SHADOW } from '../theme/pop-theme'

const DURATIONS = [
  { label: '1M', secs: 60 },
  { label: '5M', secs: 300 },
  { label: '15M', secs: 900 },
]
/** 0.01 · 0.025 · 0.05 · 0.1 · 0.25 SOL. 1 PLAY = 0.001 devnet SOL (display convention). */
const STAKES_PLAY = [10, 25, 50, 100, 250]
const BAND_PCTS = [0.05, 0.1, 0.25] // range half-width as % of price

export function PorpsFeature() {
  const { account, connect, disconnect } = useMobileWallet()
  const balanceQuery = useBalanceQuery()
  const priceQuery = usePythPrice()
  const { openPositionMutation, settleMutation, configQuery, initializeMutation } = usePorpsProgram()

  const [mode, setMode] = useState<number>(MODE_UPDOWN)
  const [direction, setDirection] = useState<0 | 1>(0)
  const [duration, setDuration] = useState(DURATIONS[1])
  const [stakePlay, setStakePlay] = useState(STAKES_PLAY[1])
  const [bandPct, setBandPct] = useState(BAND_PCTS[1])
  const [lastSig, setLastSig] = useState<string | null>(null)
  const [ticket, setTicket] = useState<RoundTicket | null>(null)
  const [walletSheet, setWalletSheet] = useState(false)
  const [failSheet, setFailSheet] = useState(false)
  const insets = useSafeAreaInsets()
  const limit = useLossLimit()
  const paused = !!(configQuery.data?.exists && configQuery.data.data.paused)
  const feeBps = configQuery.data?.exists ? Number(configQuery.data.data.feeBps) : 200
  const offline = priceQuery.isError
  // eslint-disable-next-line react-hooks/purity -- wall-clock time is the point here; re-evaluated on each render
  const staleMin = priceQuery.dataUpdatedAt ? Math.floor((Date.now() - priceQuery.dataUpdatedAt) / 60_000) : 0
  const modeTabs = [
    { id: MODE_UPDOWN, label: 'UP / DOWN', on: FEATURES.updown },
    { id: MODE_RANGE, label: 'RANGE', on: FEATURES.range },
  ].filter((t) => t.on)

  const price = priceQuery.data?.price ?? 0
  const halfWidthBps = Math.round(bandPct * 100)
  const multiplier = mode === MODE_UPDOWN ? UPDOWN_MULTIPLIER : rangeMultiplier(halfWidthBps, duration.secs)
  const stakeLamports = Number(playToLamports(stakePlay))
  const potentialPayoutLamports = Math.floor((stakeLamports * multiplier) / 10_000)

  const isBusy = openPositionMutation.isPending || settleMutation.isPending || initializeMutation.isPending
  const fail = openPositionMutation.error ? errorReason(openPositionMutation.error) : null
  const connected = !!account
  const canBet = connected && !!price && !offline && !paused && !isBusy && !limit.locked

  async function connectWallet() {
    try {
      await connectWithTimeout(() => connect())
      setWalletSheet(false)
    } catch (e) {
      reportWalletError(e, 'connect')
      setWalletSheet(true)
    }
  }

  function placeBet() {
    if (!account || !price || !canBet) return
    hMedium()
    const betMode = mode
    const betDirection = direction
    const nonce = BigInt(Date.now())
    let built: { strike: bigint; lower: bigint; upper: bigint; multiplier: number } | null = null
    openPositionMutation.mutate(
      {
        mode: betMode,
        direction: betDirection,
        // Strike and bounds are anchored to the same on-chain Pyth price the program checks.
        build: (onChainPrice) => {
          if (betMode === MODE_UPDOWN) {
            const strike = upDownStrike(onChainPrice, betDirection)
            built = { strike, lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER }
          } else {
            const { lower, upper } = rangeBounds(onChainPrice, halfWidthBps)
            built = { strike: 0n, lower, upper, multiplier: rangeMultiplier(halfWidthBps, duration.secs) }
          }
          return built
        },
        durationSecs: duration.secs,
        stakeLamports: BigInt(stakeLamports),
        nonce,
      },
      {
        onSuccess: async (sig) => {
          setLastSig(sig)
          const [position] = await findPositionPda({ user: account.address, nonce })
          if (built)
            setTicket({
              position,
              mode: betMode,
              direction: betDirection,
              ...built,
              stake: BigInt(stakeLamports),
              // Close enough for the countdown; the program's clock decides.
              expiry: Math.floor(Date.now() / 1000) + duration.secs,
            })
        },
        onError: () => setFailSheet(true),
      },
    )
  }

  return (
    <ScrollView
      className="flex-1 bg-lcd"
      contentContainerClassName="items-center px-4"
      contentContainerStyle={{ paddingTop: Math.max(insets.top, 36) + 8, paddingBottom: insets.bottom + 24 }}
    >
      {/* Wordmark + the two places that own the rest of the app. */}
      <View className="w-full max-w-sm flex-row items-center justify-between">
        <Text className="font-display text-[26px] leading-none text-lcd-text">PORPS</Text>
        <View className="flex-row gap-2">
          <Pressable
            onPress={() => router.push('/bets')}
            accessibilityRole="button"
            accessibilityLabel="My bets"
            className="rounded-full bg-lcd-panel px-3 py-1.5 active:opacity-75"
            style={CARD_SHADOW}
          >
            <Text className="font-mono text-[10px] uppercase tracking-[0.07em] text-lcd-text">My bets</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="You and settings"
            className="rounded-full bg-lcd-panel px-3 py-1.5 active:opacity-75"
            style={CARD_SHADOW}
          >
            <Text className="font-mono text-[10px] uppercase tracking-[0.07em] text-lcd-text">You</Text>
          </Pressable>
        </View>
      </View>

      {/* System banners */}
      <View className="mt-4 w-full items-center">
        {offline ? (
          <Banner
            tone="warn"
            text="No connection · prices paused"
            action="RETRY"
            onAction={() => priceQuery.refetch()}
          />
        ) : null}
        {limit.locked ? (
          <Banner tone="ink" text="Daily limit reached · games unlock at 00:00 Accra · Arcade stays open" />
        ) : null}
        {paused ? <Banner tone="ink" text="New calls paused by the house · open calls still settle" /> : null}
      </View>

      {/* Live price — the hero number */}
      <View className="mb-6 mt-4 items-center">
        <Tag>
          {priceQuery.isLoading ? 'Connecting to Pyth…' : offline ? `Stale · ${staleMin} min` : 'SOL / USD · Pyth · live'}
        </Tag>
        {priceQuery.isLoading ? (
          <Skeleton className="mt-2 h-[62px] w-56" />
        ) : (
          <DigitRoll
            value={price ? `$${price.toFixed(2)}` : '···'}
            className={`font-display text-[72px] leading-[0.85] ${offline ? 'text-lcd-dim' : 'text-lcd-text'}`}
          />
        )}
      </View>

      {/* Current round: live projection → inking → result */}
      {ticket ? (
        <View className="mb-6 w-full max-w-sm">
          <PorpsCurrentRound key={ticket.position} ticket={ticket} feeBps={feeBps} />
        </View>
      ) : null}

      {/* Wallet chip */}
      <View className="mb-6 w-full max-w-sm rounded-[26px] bg-lcd-panel p-4" style={CARD_SHADOW}>
        <View className="flex-row items-center justify-between">
          <View>
            <Tag>{connected ? 'Wallet connected' : 'No wallet'}</Tag>
            <Text className="mt-0.5 font-ui text-[15px] text-lcd-text">
              {connected ? `${account.address.slice(0, 4)}…${account.address.slice(-4)}` : 'tap connect to start'}
            </Text>
          </View>
          <View className="items-end">
            <Tag>Balance</Tag>
            <Text className="mt-0.5 font-display text-[20px] leading-none text-lcd-text">
              {balanceQuery.data != null ? `${formatPlay(balanceQuery.data)} PLAY` : '—'}
            </Text>
          </View>
        </View>
        <Pressable
          disabled={isBusy}
          onPress={async () => {
            if (connected) await disconnect().catch(() => undefined)
            else await connectWallet()
          }}
          className={`mt-4 rounded-full py-3.5 active:opacity-85 ${
            connected ? 'border-[1.5px] border-lcd-text' : 'bg-lcd-yellow'
          }`}
        >
          <Text className={`text-center font-ui text-[15px] ${connected ? 'text-lcd-text' : 'text-lcd-ink'}`}>
            {connected ? 'Disconnect wallet' : 'Connect wallet'}
          </Text>
        </Pressable>
      </View>

      {/* More modes: Lucky, Moonshot, Arcade, Ranks (routes in src/app/mode/[mode].tsx) */}
      <ModeGrid paused={paused} />

      {/* Mode tabs */}
      <View className="mb-6 w-full max-w-sm flex-row gap-2 rounded-full bg-lcd-panel2 p-1">
        {modeTabs.map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setMode(t.id)}
            className={`flex-1 items-center rounded-full py-2.5 ${mode === t.id ? 'bg-lcd-yellow' : ''}`}
          >
            <Text className={`font-mono text-[12px] tracking-[0.04em] ${mode === t.id ? 'text-lcd-ink' : 'text-lcd-dim'}`}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Controls */}
      <View className="mb-6 w-full max-w-sm rounded-[28px] bg-lcd-panel p-4" style={CARD_SHADOW}>
        {mode === MODE_UPDOWN ? (
          <View className="mb-4">
            <Tag>Call the move</Tag>
            <View className="mt-2 flex-row gap-2.5">
              {([0, 1] as const).map((d) => (
                <Pressable
                  key={d}
                  onPress={() => setDirection(d)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: direction === d }}
                  className={`flex-1 items-center rounded-full py-4 ${d === 0 ? 'bg-lcd-yellow' : 'bg-lcd-red'} ${
                    direction === d ? 'opacity-100' : 'opacity-45'
                  }`}
                >
                  <Text className={`font-display text-[22px] leading-none ${d === 0 ? 'text-lcd-ink' : 'text-white'}`}>
                    {d === 0 ? '▲ UP' : '▼ DOWN'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <View className="mb-4">
            <Tag>Band width</Tag>
            <View className="mt-2 flex-row gap-2">
              {BAND_PCTS.map((b) => (
                <Pressable
                  key={b}
                  onPress={() => setBandPct(b)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: bandPct === b }}
                  className={`flex-1 items-center rounded-full py-3 ${bandPct === b ? 'bg-lcd-yellow' : 'bg-lcd-panel2'}`}
                >
                  <Text
                    className={`font-display text-[18px] leading-none ${bandPct === b ? 'text-lcd-ink' : 'text-lcd-dim'}`}
                  >
                    ±{b}%
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Duration */}
        <Tag>Duration</Tag>
        <View className="mb-4 mt-2 flex-row gap-2">
          {DURATIONS.map((d) => (
            <Pressable
              key={d.secs}
              onPress={() => setDuration(d)}
              accessibilityRole="radio"
              accessibilityState={{ selected: duration.secs === d.secs }}
              className={`flex-1 items-center rounded-full py-3 ${duration.secs === d.secs ? 'bg-lcd-yellow' : 'bg-lcd-panel2'}`}
            >
              <Text
                className={`font-display text-[18px] leading-none ${duration.secs === d.secs ? 'text-lcd-ink' : 'text-lcd-dim'}`}
              >
                {d.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Stake */}
        <Tag>Stake · PLAY</Tag>
        <View className="mb-4 mt-2 flex-row gap-2">
          {STAKES_PLAY.map((s) => (
            <Pressable
              key={s}
              onPress={() => {
                hSelect()
                setStakePlay(s)
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: stakePlay === s }}
              className={`flex-1 items-center rounded-full py-3 ${stakePlay === s ? 'bg-lcd-yellow' : 'bg-lcd-panel2'}`}
            >
              <Text
                className={`font-display text-[17px] leading-none ${stakePlay === s ? 'text-lcd-ink' : 'text-lcd-dim'}`}
              >
                {s}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Multiplier — Cloud Mist wash, the numbers are the content */}
        <View className="mb-4 rounded-[22px] bg-lcd-mint p-4">
          <View className="flex-row items-center justify-between">
            <View>
              <Tag>Multiplier</Tag>
              <Text className="font-display text-[30px] leading-none text-lcd-text">
                {(multiplier / 10_000).toFixed(2)}×
              </Text>
            </View>
            <View className="items-end">
              <Tag>Win pays</Tag>
              <Text className="font-display text-[30px] leading-none text-lcd-text">
                {formatPlay(potentialPayoutLamports)}
              </Text>
            </View>
          </View>
        </View>

        {/* The decisive action: Highlighter pill. */}
        <Pressable
          disabled={!canBet}
          onPress={placeBet}
          className={`rounded-full py-4 active:opacity-85 ${canBet ? 'bg-lcd-yellow' : 'bg-lcd-panel2'}`}
        >
          <Text className={`text-center font-ui text-[16px] ${canBet ? 'text-lcd-ink' : 'text-lcd-dim'}`}>
            {isBusy
              ? 'Sending…'
              : offline
                ? 'Waiting for prices'
                : paused
                  ? 'Paused'
                  : !connected
                    ? 'Connect to play'
                    : direction === 0
                      ? 'Call up'
                      : 'Call down'}
          </Text>
        </Pressable>

        {lastSig ? (
          <Text className="mt-3 text-center font-body text-[10px] text-lcd-dim">sent {lastSig.slice(0, 16)}…</Text>
        ) : null}
        {fail && !failSheet ? (
          <Text className="mt-3 text-center font-ui text-[12px] text-lcd-red">{fail.title}</Text>
        ) : null}
      </View>

      {/* Legal footer — recessed paper, the only place the disclaimer lives. */}
      <View className="w-full max-w-sm rounded-[22px] bg-lcd-panel2 p-4">
        <Text className="font-body text-[10px] leading-[15px] uppercase tracking-[0.03em] text-lcd-dim">
          PLAY credits on Solana devnet · no cash value · 18+.{' '}
          {RELAYER_URL
            ? 'Network fees sponsored · bets settle automatically at expiry.'
            : 'Settle your bets from My bets after expiry.'}
        </Text>
      </View>
      <WalletRejectedSheet visible={walletSheet} onRetry={connectWallet} onClose={() => setWalletSheet(false)} />
      <TxFailedSheet
        visible={failSheet && !!fail && fail.kind !== 'rejected'}
        title={fail?.title ?? ''}
        detail={fail?.detail ?? ''}
        raw={fail?.raw ?? ''}
        needsFunds={fail?.kind === 'funds'}
        onRetry={() => {
          setFailSheet(false)
          openPositionMutation.reset()
          placeBet()
        }}
        onClose={() => setFailSheet(false)}
      />
    </ScrollView>
  )
}
