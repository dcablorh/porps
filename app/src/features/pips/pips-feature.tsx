import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useBalanceQuery } from '../../account/data-access/use-balance-query'
import { formatError } from '../../utils/format-error'
import { usePythPrice } from './data-access/use-pyth-price'
import { MODE_RANGE, MODE_UPDOWN, usePipsProgram } from './data-access/use-pips-program'

/** v1 pricing: house edge 5%, multiplier = 0.95 / implied probability (1e4 units). */
function upDownMultiplier(): number {
  return 19_000 // ~1.9x at-market bet
}
function rangeMultiplier(price: number, bandPct: number): number {
  // probability the price stays inside a band of width bandPct% for the window
  const p = Math.min(0.9, Math.max(0.08, bandPct * 0.055))
  return Math.round((0.95 / p) * 10_000)
}

const DURATIONS = [
  { label: '1m', secs: 60 },
  { label: '5m', secs: 300 },
  { label: '15m', secs: 900 },
]
const STAKES = [0.01, 0.05, 0.2]
const BAND_PCTS = [0.5, 1, 2] // range width as % of price

export function PipsFeature() {
  const { account, connect, disconnect } = useMobileWallet()
  const balanceQuery = useBalanceQuery()
  const priceQuery = usePythPrice()
  const {
    openPositionMutation,
    settleMutation,
    configQuery,
    initializeMutation,
  } = usePipsProgram()

  const [mode, setMode] = useState<number>(MODE_UPDOWN)
  const [direction, setDirection] = useState<0 | 1>(0)
  const [duration, setDuration] = useState(DURATIONS[1])
  const [stakeSol, setStakeSol] = useState(STAKES[1])
  const [bandPct, setBandPct] = useState(BAND_PCTS[1])
  const [lastSig, setLastSig] = useState<string | null>(null)

  const price = priceQuery.data?.price ?? 0
  const multiplier =
    mode === MODE_UPDOWN ? upDownMultiplier() : rangeMultiplier(price, bandPct)
  const stakeLamports = Math.round(stakeSol * 1_000_000_000)
  const potentialPayout = (stakeLamports * multiplier) / 10_000 / 1_000_000_000

  const isBusy = openPositionMutation.isPending || settleMutation.isPending || initializeMutation.isPending
  const error = openPositionMutation.error ?? settleMutation.error ?? initializeMutation.error

  function placeBet() {
    if (!account || !price) return
    const nonce = Math.floor(Date.now() / 1000)
    const strike = Math.round(direction === 0 ? price * 1.001 : price * 0.999) // ±0.1% threshold
    const band = (price * bandPct) / 100
    openPositionMutation.mutate(
      {
        mode,
        direction,
        strike,
        lower: Math.round(price - band),
        upper: Math.round(price + band),
        multiplier,
        durationSecs: duration.secs,
        stake: stakeLamports,
        nonce,
      },
      { onSuccess: (sig) => setLastSig(sig) },
    )
  }

  const connected = !!account

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="items-center px-4 pt-12 pb-10">
      {/* Wordmark */}
      <Text className="text-3xl font-extrabold tracking-tight text-brand-500 mb-1">PIPS</Text>
      <Text className="text-xs font-bold uppercase tracking-[0.18em] text-gray-500 mb-6">don't trade, just play</Text>

      {/* Wallet chip */}
      <View className="card-neo w-full max-w-sm flex-row items-center justify-between px-4 py-3 mb-4">
        <View>
          <Text className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">Wallet</Text>
          <Text className="text-sm font-bold text-white">
            {connected ? `${account.address.slice(0, 4)}…${account.address.slice(-4)}` : 'Not connected'}
          </Text>
        </View>
        <View className="items-end">
          <Text className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">Balance</Text>
          <Text className="text-sm font-bold text-white">
            {balanceQuery.data !== undefined ? `${Number(balanceQuery.data) / 1e9} SOL` : '—'}
          </Text>
        </View>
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
          className="rounded-full bg-brand-500 px-4 py-2 active:bg-brand-700"
        >
          <Text className="text-xs font-bold text-white">{connected ? 'Disconnect' : 'Connect'}</Text>
        </Pressable>
      </View>

      {/* Live price */}
      <View className="card-neo w-full max-w-sm items-center py-4 mb-4">
        <Text className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500 mb-1">SOL / USD · Pyth</Text>
        <Text className="text-4xl font-extrabold text-white tabular-nums">
          {price ? `$${price.toFixed(2)}` : '···'}
        </Text>
      </View>

      {/* Mode tabs */}
      <View className="w-full max-w-sm flex-row gap-2 mb-4">
        {[
          { id: MODE_UPDOWN, label: 'UP / DOWN' },
          { id: MODE_RANGE, label: 'RANGE' },
        ].map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setMode(t.id)}
            className={`flex-1 rounded-xl border py-3 ${
              mode === t.id ? 'border-brand-500 bg-brand-500/20' : 'border-line bg-panel'
            }`}
          >
            <Text className={`text-center text-xs font-bold tracking-widest ${mode === t.id ? 'text-brand-300' : 'text-gray-400'}`}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Controls */}
      <View className="card-neo w-full max-w-sm p-4 mb-4">
        {mode === MODE_UPDOWN ? (
          <View className="flex-row gap-2 mb-4">
            {([0, 1] as const).map((d) => (
              <Pressable
                key={d}
                onPress={() => setDirection(d)}
                className={`flex-1 rounded-xl border py-4 ${
                  direction === d
                    ? d === 0
                      ? 'border-emerald-500 bg-emerald-500/15'
                      : 'border-rose-500 bg-rose-500/15'
                    : 'border-line bg-panel'
                }`}
              >
                <Text className={`text-center text-lg font-extrabold ${direction === d ? (d === 0 ? 'text-emerald-400' : 'text-rose-400') : 'text-gray-500'}`}>
                  {d === 0 ? '▲ UP' : '▼ DOWN'}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View className="mb-4">
            <Text className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500 mb-2">Band width</Text>
            <View className="flex-row gap-2">
              {BAND_PCTS.map((b) => (
                <Pressable
                  key={b}
                  onPress={() => setBandPct(b)}
                  className={`flex-1 rounded-xl border py-3 ${bandPct === b ? 'border-brand-500 bg-brand-500/20' : 'border-line bg-panel'}`}
                >
                  <Text className={`text-center text-sm font-bold ${bandPct === b ? 'text-brand-300' : 'text-gray-400'}`}>
                    ±{b}%
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Duration */}
        <Text className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500 mb-2">Duration</Text>
        <View className="flex-row gap-2 mb-4">
          {DURATIONS.map((d) => (
            <Pressable
              key={d.secs}
              onPress={() => setDuration(d)}
              className={`flex-1 rounded-xl border py-3 ${duration.secs === d.secs ? 'border-brand-500 bg-brand-500/20' : 'border-line bg-panel'}`}
            >
              <Text className={`text-center text-sm font-bold ${duration.secs === d.secs ? 'text-brand-300' : 'text-gray-400'}`}>
                {d.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Stake */}
        <Text className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500 mb-2">Stake (SOL)</Text>
        <View className="flex-row gap-2 mb-4">
          {STAKES.map((s) => (
            <Pressable
              key={s}
              onPress={() => setStakeSol(s)}
              className={`flex-1 rounded-xl border py-3 ${stakeSol === s ? 'border-brand-500 bg-brand-500/20' : 'border-line bg-panel'}`}
            >
              <Text className={`text-center text-sm font-bold ${stakeSol === s ? 'text-brand-300' : 'text-gray-400'}`}>
                {s}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Multiplier + payout */}
        <View className="flex-row items-center justify-between rounded-xl bg-black/40 px-4 py-3 mb-4">
          <View>
            <Text className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">Multiplier</Text>
            <Text className="text-xl font-extrabold text-brand-300 tabular-nums">{(multiplier / 10_000).toFixed(2)}x</Text>
          </View>
          <View className="items-end">
            <Text className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">Win pays</Text>
            <Text className="text-xl font-extrabold text-white tabular-nums">{potentialPayout.toFixed(3)} SOL</Text>
          </View>
        </View>

        {/* BET button */}
        <Pressable
          disabled={isBusy || !connected || !price}
          onPress={placeBet}
          className={`rounded-xl bg-brand-500 py-4 active:bg-brand-700 ${isBusy || !connected || !price ? 'opacity-50' : ''}`}
        >
          <Text className="text-center text-base font-extrabold tracking-widest text-white">
            {isBusy ? 'SENDING…' : 'PLACE BET'}
          </Text>
        </Pressable>

        {configQuery.isLoading ? <Text className="text-center text-xs text-gray-500 mt-2">loading program…</Text> : null}
        {configQuery.data && !configQuery.data.data.paused ? null : configQuery.data ? (
          <Text className="text-center text-xs text-rose-400 mt-2">platform paused</Text>
        ) : null}
        {lastSig ? <Text className="text-center text-xs text-brand-300 mt-2">sent: {lastSig.slice(0, 12)}…</Text> : null}
        {error ? <Text className="text-center text-xs text-rose-400 mt-2">{formatError(error)}</Text> : null}
      </View>

      {/* Active positions */}
      <View className="card-neo w-full max-w-sm p-4">
        <Text className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500 mb-2">My positions</Text>
        <Text className="text-xs text-gray-400">
          Open bets settle automatically after expiry. Settlement list lands with the indexer.
        </Text>
      </View>
    </ScrollView>
  )
}
