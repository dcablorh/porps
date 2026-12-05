import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { findPositionPda } from '@project/anchor'
import { FEATURES } from '../../config/features'
import { hMedium, hSelect } from './modes/haptic'
import { errorReason } from './data-access/error-reason'
import { PorpsCurrentRound, type RoundTicket } from './porps-current-round'
import { Banner, Skeleton, TxFailedSheet, WalletRejectedSheet } from './ui/porps-ui-states'
import { DigitRoll } from './ui/porps-ui-motion'
import { PlaySettingsCard } from './ui/porps-ui-limit'
import { useLossLimit } from './data-access/loss-limit'
import { setLossLimit, updatePrefs, usePrefsState } from './data-access/player-prefs'
import { usePlayerWallet as useMobileWallet } from '../session/use-player-wallet'
import { useBalanceQuery } from '../account/data-access/use-balance-query'
import { usePythPrice } from './data-access/use-pyth-price'
import { MODE_RANGE, MODE_UPDOWN, usePorpsProgram } from './data-access/use-porps-program'
import { rangeBounds, rangeMultiplier, UPDOWN_MULTIPLIER, upDownStrike } from './data-access/pricing'
import { formatPlay, playToLamports } from './data-access/play-units'
import { RELAYER_URL } from './data-access/relayer'
import { PorpsPositions } from './porps-positions'
import { ModeGrid } from './ui/porps-ui-mode-grid'
import { Tag } from './ui/porps-ui-primitives'
import { reportWalletError } from './data-access/wallet-errors'
import { connectWithTimeout } from './data-access/wallet-request'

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
  const prefs = usePrefsState().prefs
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
      className="flex-1 bg-dusk-violet"
      contentContainerClassName="items-center px-4"
      contentContainerStyle={{ paddingTop: Math.max(insets.top, 36) + 8, paddingBottom: insets.bottom + 24 }}
    >
      {/* Brand wordmark — the name IS the mark */}
      <Text className="font-display text-[30px] font-extrabold leading-none text-hi-vis-yellow">PORPS</Text>
      <Tag dark>CALL THE NEXT TICK</Tag>

      {/* System banners (spec §25) */}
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
        <Tag dark>
          {priceQuery.isLoading ? 'CONNECTING TO PYTH…' : offline ? `STALE · ${staleMin} MIN` : 'SOL/USD · PYTH · LIVE'}
        </Tag>
        {priceQuery.isLoading ? (
          <Skeleton className="mt-2 h-[62px] w-56" />
        ) : (
          <DigitRoll
            value={price ? `$${price.toFixed(2)}` : '···'}
            className={`font-display text-[72px] font-black leading-[0.85] ${offline ? 'text-lilac-shadow' : 'text-hi-vis-yellow'}`}
          />
        )}
      </View>

      {/* Current round: live projection → inking → result */}
      {ticket ? (
        <View className="mb-6 w-full max-w-sm">
          <PorpsCurrentRound key={ticket.position} ticket={ticket} feeBps={feeBps} />
        </View>
      ) : null}

      {/* Wallet chip — bone white card */}
      <View className="w-full max-w-sm mb-6 rounded-md bg-bone-white p-[17px]">
        <View className="flex-row items-center justify-between">
          <View>
            <Tag>{connected ? 'WALLET CONNECTED' : 'NO WALLET'}</Tag>
            <Text className="font-ui text-[16px] font-bold text-ink-black">
              {connected ? `${account.address.slice(0, 4)}…${account.address.slice(-4)}` : 'tap connect to start'}
            </Text>
          </View>
          <View className="items-end">
            <Tag>BALANCE</Tag>
            <Text className="font-ui text-[16px] font-bold text-ink-black">
              {balanceQuery.data != null ? `${formatPlay(balanceQuery.data)} PLAY` : '—'}
            </Text>
          </View>
        </View>
        {/* Gate pill — the only filled CTA */}
        <Pressable
          disabled={isBusy}
          onPress={async () => {
            if (connected) await disconnect().catch(() => undefined)
            else await connectWallet()
          }}
          className="mt-4 rounded-full bg-bone-white border-[2px] border-ink-black px-[17px] py-3 active:bg-hi-vis-yellow"
        >
          <Text className="text-center font-cta text-[16px] leading-none tracking-[0.05em] text-pure-black">
            {connected ? 'DISCONNECT WALLET' : 'CONNECT WALLET'}
          </Text>
        </Pressable>
      </View>

      {/* More modes: Lucky, Moonshot, Arcade, Ranks (routes in src/app/mode/[mode].tsx) */}
      <ModeGrid paused={paused} />

      {/* Mode tags */}
      <View className="w-full max-w-sm flex-row gap-3 mb-6">
        {modeTabs.map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setMode(t.id)}
            className={`flex-1 items-center rounded-full border-[2px] py-3 ${
              mode === t.id ? 'border-hi-vis-yellow' : 'border-bone-white/60'
            }`}
          >
            <Text
              className={`font-cta text-[16px] leading-none tracking-[0.05em] ${
                mode === t.id ? 'text-hi-vis-yellow' : 'text-bone-white'
              }`}
            >
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Controls — dark text card on the violet stage */}
      <View className="w-full max-w-sm rounded-md bg-bone-white p-[17px] mb-6">
        {mode === MODE_UPDOWN ? (
          <View className="mb-4">
            <Tag>CALL THE MOVE</Tag>
            <View className="mt-2 flex-row gap-3">
              {([0, 1] as const).map((d) => (
                <Pressable
                  key={d}
                  onPress={() => setDirection(d)}
                  className={`flex-1 items-center rounded-md border-[2px] py-4 ${
                    direction === d
                      ? d === 0
                        ? 'border-matcha-cream bg-matcha-cream'
                        : 'border-firecracker-red bg-firecracker-red'
                      : 'border-ink-black/20'
                  }`}
                >
                  <Text
                    className={`font-display text-[20px] font-extrabold leading-none ${
                      direction === d ? (d === 0 ? 'text-ink-black' : 'text-bone-white') : 'text-ink-black/40'
                    }`}
                  >
                    {d === 0 ? '▲ UP' : '▼ DOWN'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <View className="mb-4">
            <Tag>BAND WIDTH</Tag>
            <View className="mt-2 flex-row gap-3">
              {BAND_PCTS.map((b) => (
                <Pressable
                  key={b}
                  onPress={() => setBandPct(b)}
                  className={`flex-1 items-center rounded-md border-[2px] py-3 ${
                    bandPct === b ? 'border-ink-black bg-lilac-shadow' : 'border-ink-black/20'
                  }`}
                >
                  <Text
                    className={`font-ui text-[16px] font-bold ${bandPct === b ? 'text-bone-white' : 'text-ink-black/40'}`}
                  >
                    ±{b}%
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Duration */}
        <Tag>DURATION</Tag>
        <View className="mt-2 mb-4 flex-row gap-3">
          {DURATIONS.map((d) => (
            <Pressable
              key={d.secs}
              onPress={() => setDuration(d)}
              className={`flex-1 items-center rounded-full border-[2px] py-3 ${
                duration.secs === d.secs ? 'border-hi-vis-yellow bg-hi-vis-yellow' : 'border-ink-black/20'
              }`}
            >
              <Text
                className={`font-mono text-[12px] leading-none ${duration.secs === d.secs ? 'text-pure-black' : 'text-ink-black/40'}`}
              >
                {d.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Stake */}
        <Tag>STAKE · PLAY</Tag>
        <View className="mt-2 mb-4 flex-row gap-3">
          {STAKES_PLAY.map((s) => (
            <Pressable
              key={s}
              onPress={() => {
                hSelect()
                setStakePlay(s)
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: stakePlay === s }}
              className={`flex-1 items-center rounded-full border-[2px] py-3 ${
                stakePlay === s ? 'border-hi-vis-yellow bg-hi-vis-yellow' : 'border-ink-black/20'
              }`}
            >
              <Text
                className={`font-mono text-[12px] leading-none ${stakePlay === s ? 'text-pure-black' : 'text-ink-black/40'}`}
              >
                {s}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Multiplier block — magenta punch accent card */}
        <View className="mb-4 rounded-md bg-magenta-punch p-[17px]">
          <View className="flex-row items-center justify-between">
            <View>
              <Tag dark>MULTIPLIER</Tag>
              <Text className="font-display text-[30px] font-extrabold leading-none text-bone-white">
                {(multiplier / 10_000).toFixed(2)}x
              </Text>
            </View>
            <View className="items-end">
              <Tag dark>WIN PAYS</Tag>
              <Text className="font-display text-[30px] font-extrabold leading-none text-hi-vis-yellow">
                {formatPlay(potentialPayoutLamports)}
              </Text>
            </View>
          </View>
        </View>

        {/* BET — outlined hi-vis action */}
        <Pressable
          disabled={!canBet}
          onPress={placeBet}
          className={`rounded-full border-[3px] border-hi-vis-yellow px-[17px] py-4 ${!canBet ? 'opacity-40' : ''}`}
        >
          <Text className="text-center font-cta text-[16px] leading-none tracking-[0.05em] text-hi-vis-yellow">
            {isBusy
              ? 'SENDING…'
              : offline
                ? 'WAITING FOR PRICES'
                : paused
                  ? 'PAUSED'
                  : !connected
                    ? 'CONNECT TO PLAY'
                    : 'PLACE BET'}
          </Text>
        </Pressable>

        {lastSig ? (
          <Text className="mt-3 text-center font-mono text-[12px] text-ink-black/60">sent {lastSig.slice(0, 16)}…</Text>
        ) : null}
        {fail && !failSheet ? (
          <Text className="mt-3 text-center font-mono text-[12px] text-firecracker-red">{fail.title}</Text>
        ) : null}
      </View>

      {/* My Bets (mockup 13): live from chain, settled from the relayer's event index */}
      <PorpsPositions />

      <PlaySettingsCard
        used={limit.usedPlay}
        limit={limit.limitPlay}
        locked={limit.locked}
        pendingRaise={limit.pendingRaise}
        haptics={prefs.haptics}
        onLimit={setLossLimit}
        onHaptics={(v) => updatePrefs({ haptics: v })}
      />

      {/* Responsible play: play money only */}
      <View className="mt-8 w-full max-w-sm rounded-md bg-pure-black p-[17px]">
        <Text className="font-mono text-[12px] leading-[16px] text-bone-white">
          PLAY CREDITS ON SOLANA DEVNET · NO CASH VALUE · 18+.{' '}
          {RELAYER_URL
            ? 'NETWORK FEES SPONSORED · BETS SETTLE AUTOMATICALLY AT EXPIRY.'
            : 'SETTLE YOUR BETS FROM MY BETS AFTER EXPIRY.'}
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
