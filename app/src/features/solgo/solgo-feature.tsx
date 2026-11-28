import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useBalanceQuery } from '../account/data-access/use-balance-query'
import { formatError } from '../../utils/format-error'
import { usePythPrice } from './data-access/use-pyth-price'
import { MODE_RANGE, MODE_UPDOWN, useSolgoProgram } from './data-access/use-solgo-program'
import { rangeBounds, rangeMultiplier, UPDOWN_MULTIPLIER, upDownStrike } from './data-access/pricing'
import { formatPlay, playToLamports } from './data-access/play-units'
import { RELAYER_URL } from './data-access/relayer'
import { SolgoPositions } from './solgo-positions'
import { ModeGrid } from './ui/solgo-ui-mode-grid'
import { Tag } from './ui/solgo-ui-primitives'

const DURATIONS = [
  { label: '1M', secs: 60 },
  { label: '5M', secs: 300 },
  { label: '15M', secs: 900 },
]
const STAKES_PLAY = [10, 50, 200] // 1 PLAY = 0.001 devnet SOL (display convention)
const BAND_PCTS = [0.05, 0.1, 0.25] // range half-width as % of price

export function SolgoFeature() {
  const { account, connect, disconnect } = useMobileWallet()
  const balanceQuery = useBalanceQuery()
  const priceQuery = usePythPrice()
  const { openPositionMutation, settleMutation, configQuery, initializeMutation } = useSolgoProgram()

  const [mode, setMode] = useState<number>(MODE_UPDOWN)
  const [direction, setDirection] = useState<0 | 1>(0)
  const [duration, setDuration] = useState(DURATIONS[1])
  const [stakePlay, setStakePlay] = useState(STAKES_PLAY[1])
  const [bandPct, setBandPct] = useState(BAND_PCTS[1])
  const [lastSig, setLastSig] = useState<string | null>(null)

  const price = priceQuery.data?.price ?? 0
  const halfWidthBps = Math.round(bandPct * 100)
  const multiplier = mode === MODE_UPDOWN ? UPDOWN_MULTIPLIER : rangeMultiplier(halfWidthBps, duration.secs)
  const stakeLamports = Number(playToLamports(stakePlay))
  const potentialPayoutLamports = Math.floor((stakeLamports * multiplier) / 10_000)

  const isBusy = openPositionMutation.isPending || settleMutation.isPending || initializeMutation.isPending
  const error = openPositionMutation.error ?? settleMutation.error ?? initializeMutation.error
  const connected = !!account

  function placeBet() {
    if (!account || !price) return
    const betMode = mode
    const betDirection = direction
    openPositionMutation.mutate(
      {
        mode: betMode,
        direction: betDirection,
        // Strike and bounds are anchored to the same on-chain Pyth price the program checks.
        build: (onChainPrice) => {
          if (betMode === MODE_UPDOWN) {
            const strike = upDownStrike(onChainPrice, betDirection)
            return { strike, lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER }
          }
          const { lower, upper } = rangeBounds(onChainPrice, halfWidthBps)
          return { strike: 0n, lower, upper, multiplier: rangeMultiplier(halfWidthBps, duration.secs) }
        },
        durationSecs: duration.secs,
        stakeLamports: BigInt(stakeLamports),
        nonce: BigInt(Date.now()),
      },
      { onSuccess: (sig) => setLastSig(sig) },
    )
  }

  return (
    <ScrollView className="flex-1 bg-dusk-violet" contentContainerClassName="items-center px-4 pt-14 pb-10">
      {/* Brand wordmark — the name IS the mark */}
      <Text className="font-display text-[30px] font-extrabold leading-none text-hi-vis-yellow">SOLGO</Text>
      <Tag dark>CALL THE NEXT TICK</Tag>

      {/* Live price — the hero number */}
      <View className="mt-8 mb-6 items-center">
        <Tag dark>SOL/USD · PYTH · LIVE</Tag>
        <Text className="font-display text-[72px] font-black leading-[0.85] text-hi-vis-yellow">
          {price ? `$${price.toFixed(2)}` : '···'}
        </Text>
      </View>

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
            try {
              if (connected) await disconnect()
              else await connect()
            } catch (e) {
              console.error('wallet action cancelled', e)
            }
          }}
          className="mt-4 rounded-full bg-bone-white border-[2px] border-ink-black px-[17px] py-3 active:bg-hi-vis-yellow"
        >
          <Text className="text-center font-cta text-[16px] leading-none tracking-[0.05em] text-pure-black">
            {connected ? 'DISCONNECT WALLET' : 'CONNECT WALLET'}
          </Text>
        </Pressable>
      </View>

      {/* More modes: Lucky, Moonshot, Arcade, Ranks (routes in src/app/mode/[mode].tsx) */}
      <ModeGrid />

      {/* Mode tags */}
      <View className="w-full max-w-sm flex-row gap-3 mb-6">
        {[
          { id: MODE_UPDOWN, label: 'UP / DOWN' },
          { id: MODE_RANGE, label: 'RANGE' },
        ].map((t) => (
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
                  <Text className={`font-ui text-[16px] font-bold ${bandPct === b ? 'text-bone-white' : 'text-ink-black/40'}`}>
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
              <Text className={`font-mono text-[12px] leading-none ${duration.secs === d.secs ? 'text-pure-black' : 'text-ink-black/40'}`}>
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
              onPress={() => setStakePlay(s)}
              className={`flex-1 items-center rounded-full border-[2px] py-3 ${
                stakePlay === s ? 'border-hi-vis-yellow bg-hi-vis-yellow' : 'border-ink-black/20'
              }`}
            >
              <Text className={`font-mono text-[12px] leading-none ${stakePlay === s ? 'text-pure-black' : 'text-ink-black/40'}`}>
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
          disabled={isBusy || !connected || !price}
          onPress={placeBet}
          className={`rounded-full border-[3px] border-hi-vis-yellow px-[17px] py-4 ${
            isBusy || !connected || !price ? 'opacity-40' : ''
          }`}
        >
          <Text className="text-center font-cta text-[16px] leading-none tracking-[0.05em] text-hi-vis-yellow">
            {isBusy ? 'SENDING…' : 'PLACE BET'}
          </Text>
        </Pressable>

        {lastSig ? <Text className="mt-3 text-center font-mono text-[12px] text-ink-black/60">sent {lastSig.slice(0, 16)}…</Text> : null}
        {error ? <Text className="mt-3 text-center font-mono text-[12px] text-firecracker-red">{formatError(error)}</Text> : null}
        {configQuery.data?.exists && configQuery.data.data.paused ? (
          <Text className="mt-3 text-center font-mono text-[12px] text-firecracker-red">PLATFORM PAUSED</Text>
        ) : null}
      </View>

      {/* My Bets (mockup 13): live from chain, settled from the relayer's event index */}
      <SolgoPositions />

      {/* Responsible play: play money only */}
      <View className="mt-8 w-full max-w-sm rounded-md bg-pure-black p-[17px]">
        <Text className="font-mono text-[12px] leading-[16px] text-bone-white">
          PLAY CREDITS ON SOLANA DEVNET · NO CASH VALUE · 18+.{' '}
          {RELAYER_URL ? 'NETWORK FEES SPONSORED · BETS SETTLE AUTOMATICALLY AT EXPIRY.' : 'SETTLE YOUR BETS FROM MY BETS AFTER EXPIRY.'}
        </Text>
      </View>
    </ScrollView>
  )
}
