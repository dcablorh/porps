/**
 * Up/Down and Range as console screens (console-spec §2, frames 04–06). Direction comes
 * from the latched lever, Range width from momentary nudges, stake from the StakeDial,
 * and the CALL key is the deck PressBar. Bet logic: use-classic-bet (same as SolgoFeature).
 */
import { useEffect, useState } from 'react'
import { Linking, Text, View } from 'react-native'
import { useConsoleHint, useConsoleLever, useConsoleLocked, useConsolePress, useConsoleStake, useInConsole } from '../../console/console-context'
import { formatPlay, playToLamports } from '../data-access/play-units'
import { rangeMultiplier, UPDOWN_MULTIPLIER } from '../data-access/pricing'
import { RELAYER_URL } from '../data-access/relayer'
import { useClassicBet } from '../data-access/use-classic-bet'
import { MODE_RANGE, MODE_UPDOWN } from '../data-access/use-solgo-program'
import { SolgoCurrentRound } from '../solgo-current-round'
import { hSelect, hWarn } from './haptic'
import { PayoutStrip, PricePanel, Ribbon, usePriceRing } from './price-panel'
import { F, L, R } from './tokens'
import { mmss } from './units'
import { NoticeLine, Segmented, Stage, TopBar } from './ui'

const UPDOWN_DURATIONS = [
  { key: '30', label: '30S', secs: 30 },
  { key: '60', label: '60S', secs: 60 },
  { key: '300', label: '5M', secs: 300 },
]
const RANGE_DURATIONS = [
  { key: '60', label: '1M', secs: 60 },
  { key: '300', label: '5M', secs: 300 },
  { key: '900', label: '15M', secs: 900 },
]
/** Range half-width: lever ▲ tighter / ▼ wider by 0.05% (5 bps), 0.05%–1.00%. */
const BAND_STEP = 5
const BAND_MIN = 5
const BAND_MAX = 100

const mono = { fontFamily: F.mono, fontSize: 11, letterSpacing: 0.9, color: L.dim }

function useNow(ms = 500) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

function ClassicScreen({ kind }: { kind: 'updown' | 'range' }) {
  const bet = useClassicBet()
  const now = useNow()
  const durations = kind === 'updown' ? UPDOWN_DURATIONS : RANGE_DURATIONS
  const [durKey, setDurKey] = useState(kind === 'updown' ? '60' : '300')
  const duration = durations.find((d) => d.key === durKey) ?? durations[1]
  const [stakePlay] = useConsoleStake(kind, kind === 'updown' ? 50 : 25)
  const [lever, setLever] = useState<'up' | 'neutral' | 'down'>('neutral')
  const [halfBps, setHalfBps] = useState(25)

  const mode = kind === 'updown' ? MODE_UPDOWN : MODE_RANGE
  const multiplier = kind === 'updown' ? UPDOWN_MULTIPLIER : rangeMultiplier(halfBps, duration.secs)
  const stakeLamports = Number(playToLamports(stakePlay))
  const payout = Math.floor((stakeLamports * multiplier) / 10_000)
  const points = usePriceRing(bet.price || undefined, bet.priceQuery.dataUpdatedAt)

  const t = bet.ticket
  const secsLeft = t ? t.expiry - now / 1000 : 0
  const live = !!t && secsLeft > 0
  const locked = bet.busy || live
  useConsoleLocked(locked)

  useConsoleLever(
    kind === 'updown'
      ? { kind: 'latched', value: lever, onChange: setLever }
      : {
          kind: 'momentary',
          onFire: (p) => {
            const next = Math.min(BAND_MAX, Math.max(BAND_MIN, halfBps + (p === 'up' ? -BAND_STEP : BAND_STEP)))
            if (next === halfBps) hWarn()
            else hSelect()
            setHalfBps(next)
          },
        },
  )

  const dirWord = lever === 'up' ? 'UP' : 'DOWN'
  const inConsole = useInConsole()
  // Hint strip (console): the round length in words.
  const dur = duration.secs < 60 ? `${duration.secs} seconds` : `${duration.secs / 60} minute${duration.secs === 60 ? '' : 's'}`
  useConsoleHint(
    t
      ? null
      : kind === 'updown'
        ? lever === 'neutral'
          ? `Pull the lever UP or DOWN to predict SOL in ${dur}.`
          : `You called ${dirWord} for ${dur}. Turn STAKE, then press CALL ${dirWord}.`
        : `SOL must stay inside the band for ${dur}. Lever ▲ tighter · ▼ wider, then LOCK BAND.`,
  )
  const pill = `${stakePlay} PLAY`
  useConsolePress(
    bet.busy
      ? { label: 'OPENING…', busy: true }
      : live
        ? { label: 'LOCKED IN', pill: mmss(secsLeft), disabled: true }
        : t
          ? { label: 'NEW CALL', pill: RELAYER_URL ? 'KEEPER SETTLES' : 'SETTLE IN MY BETS', onPress: bet.clear }
          : !bet.account
            ? { label: 'CONNECT WALLET', onPress: bet.connectWallet }
            : bet.fail?.kind === 'funds'
              ? { label: 'TOP UP FROM FAUCET', onPress: () => void Linking.openURL('https://faucet.solana.com') }
              : kind === 'updown' && lever === 'neutral'
                ? { label: 'PICK ▲ OR ▼', disabled: true }
                : {
                    label: kind === 'updown' ? `CALL ${dirWord}` : 'LOCK BAND',
                    pill,
                    disabled: !bet.canBet,
                    a11y: kind === 'updown' ? `Call ${dirWord}, stake ${stakePlay} play` : `Lock band plus minus ${halfBps / 100} percent, stake ${stakePlay} play`,
                    onPress: () =>
                      bet.placeBet({ mode, direction: lever === 'down' ? 1 : 0, durationSecs: duration.secs, stakePlay, halfWidthBps: halfBps }),
                  },
  )

  const price = bet.price
  const lines =
    kind === 'range' && price
      ? [
          { value: price * (1 + halfBps / 10_000), label: (price * (1 + halfBps / 10_000)).toFixed(2), color: L.yellow },
          { value: price * (1 - halfBps / 10_000), label: (price * (1 - halfBps / 10_000)).toFixed(2), color: L.yellow },
        ]
      : kind === 'updown' && price && lever !== 'neutral'
        ? [{ value: price * (lever === 'up' ? 1.001 : 0.999), label: `STRIKE ${(price * (lever === 'up' ? 1.001 : 0.999)).toFixed(2)}`, color: lever === 'up' ? L.green : L.red }]
        : []

  const ribbon =
    kind === 'updown' ? (
      <Ribbon text={lever === 'up' ? '▲ UP LATCHED' : lever === 'down' ? '▼ DOWN LATCHED' : 'LEVER NEUTRAL'} tone={lever === 'up' ? 'matcha' : lever === 'down' ? 'red' : 'ink'} />
    ) : (
      <Text style={[mono, { color: L.ink, backgroundColor: L.yellow, borderWidth: 2, borderColor: L.line, borderRadius: R.full, paddingHorizontal: 10, paddingVertical: 2, marginTop: 6, overflow: 'hidden' }]}>{`±${(halfBps / 100).toFixed(2)}%`}</Text>
    )

  return (
    <Stage>
      <TopBar
        title={kind === 'updown' ? 'UP / DOWN' : 'RANGE'}
        right={<Segmented items={durations.map((d) => ({ key: d.key, label: d.label }))} value={durKey} onChange={setDurKey} disabled={locked} />}
      />
      <PricePanel
        title={bet.priceQuery.isLoading ? 'CONNECTING TO PYTH…' : bet.offline ? 'STALE · PRICES PAUSED' : 'SOL/USD · PYTH'}
        price={price ? `$${price.toFixed(2)}` : '···'}
        points={points}
        lines={lines}
        ribbon={ribbon}
        minHeight={t ? 110 : kind === 'range' ? 240 : 200}
      />
      {t ? (
        <View style={{ marginTop: 10 }}>
          <SolgoCurrentRound key={t.position} ticket={t} feeBps={bet.feeBps} />
        </View>
      ) : (
        <>
          <PayoutStrip
            left={`STAKE · ${(multiplier / 10_000).toFixed(2)}X`}
            leftBig={`${stakePlay} PLAY`}
            right={kind === 'updown' ? 'WIN PAYS' : 'STAYS INSIDE → PAYS'}
            rightBig={formatPlay(payout)}
          />
          {inConsole ? null : (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
            <Text style={mono}>{kind === 'updown' ? `LEVER ${lever === 'up' ? '▲' : lever === 'down' ? '▼' : '·'} · DIAL ${stakePlay} · PRESS` : 'LEVER ▲ TIGHTER · ▼ WIDER'}</Text>
            <Text style={mono}>{`= ${(stakeLamports / 1e9).toFixed(3)} SOL`}</Text>
          </View>
          )}
        </>
      )}
      {bet.fail ? <Text style={[mono, { color: L.red, marginTop: 8 }]}>{`${bet.fail.title} · ${bet.fail.detail}`.toUpperCase()}</Text> : null}
      {bet.connectError ? <Text style={[mono, { color: L.red, marginTop: 8 }]}>WALLET DID NOT CONNECT · PRESS TO TRY AGAIN</Text> : null}
      <View style={{ marginTop: 8 }}>
        <NoticeLine center>PYTH PRICE DECIDES · NO CASH VALUE · 18+</NoticeLine>
      </View>
    </Stage>
  )
}

export const UpDownScreen = () => <ClassicScreen kind="updown" />
export const RangeScreen = () => <ClassicScreen kind="range" />
