/**
 * The bet you just placed: live "Right now you'd take" projection (§22), then the
 * "Inking the result…" beat (§23) while the keeper settles, then a stamped result.
 */
import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { playResultFx } from '../console/console-fx'
import { hLight } from './modes/haptic'
import { sfx } from './modes/sfx'
import { formatPlay } from './data-access/play-units'
import { RELAYER_URL } from './data-access/relayer'
import { useBetHistory } from './data-access/use-bet-history'
import { usePythPrice } from './data-access/use-pyth-price'
import { useSolgoPositions } from './data-access/use-solgo-positions'
import { InkingBeat, LiveProjection } from './ui/solgo-ui-motion'

export interface RoundTicket {
  position: string
  mode: number // 0 updown, 1 range
  direction: 0 | 1
  /** Raw feed units (expo -8) */
  strike: bigint
  lower: bigint
  upper: bigint
  stake: bigint
  multiplier: number
  expiry: number
}

const EXPO = 1e-8

export function SolgoCurrentRound({ ticket, feeBps }: { ticket: RoundTicket; feeBps: number }) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 250)
    return () => clearInterval(t)
  }, [])
  const price = usePythPrice({ refetchIntervalMs: 1000 })
  const positions = useSolgoPositions()
  const history = useBetHistory()
  const live = price.data?.price
  const secondsLeft = Math.max(0, ticket.expiry - now)

  const winning =
    live === undefined
      ? false
      : ticket.mode === 1
        ? live >= Number(ticket.lower) * EXPO && live <= Number(ticket.upper) * EXPO
        : ticket.direction === 0
          ? live > Number(ticket.strike) * EXPO
          : live < Number(ticket.strike) * EXPO
  const gross = (ticket.stake * BigInt(ticket.multiplier)) / 10_000n
  const winNet = gross - (gross * BigInt(feeBps)) / 10_000n - ticket.stake
  const amount = `${winning ? formatPlay(winNet, { signed: true }) : `−${formatPlay(ticket.stake)}`} PLAY`
  const cushion =
    live === undefined
      ? '…'
      : ticket.mode === 1
        ? winning
          ? `INSIDE · ${Math.min(live - Number(ticket.lower) * EXPO, Number(ticket.upper) * EXPO - live).toFixed(2)} TO EDGE`
          : 'OUTSIDE THE BAND'
        : `${winning ? '▲' : '▼'} ${Math.abs(live - Number(ticket.strike) * EXPO).toFixed(2)} ${winning ? 'CUSHION' : 'SHORT'}`

  // Inking plates
  const entry = history.data?.find((e) => e.position === ticket.position)
  const priceLocked = (price.data?.publish_time ?? 0) >= ticket.expiry
  const closed = positions.isSuccess && !(positions.data ?? []).some((p) => p.address === ticket.position)
  const credited = !!entry
  const plates = [
    { label: `PYTH PRICE ${live ? live.toFixed(2) : ''}`, done: priceLocked, color: 'yellow' as const },
    { label: 'PROGRAM CHECK', done: closed, color: 'magenta' as const },
    { label: 'CREDITS TO WALLET', done: credited, color: 'ink' as const },
  ]
  const doneCount = plates.filter((p) => p.done).length
  const lastCount = useRef(0)
  useEffect(() => {
    if (doneCount > lastCount.current) {
      hLight()
      sfx('ink-roll')
    }
    lastCount.current = doneCount
  }, [doneCount])
  const resulted = useRef(false)
  useEffect(() => {
    if (entry && !resulted.current) {
      resulted.current = true
      playResultFx(entry.status === 'WON', entry.status === 'REFUNDED' ? undefined : `${formatPlay(BigInt(entry.payout ?? '0') - ticket.stake, { signed: true })} PLAY`)
    }
  }, [entry])

  if (secondsLeft > 0)
    return <LiveProjection winning={winning} amount={amount} cushion={cushion} secondsLeft={secondsLeft} />
  if (!entry && !RELAYER_URL)
    return (
      <View className="w-full rounded-[28px] border-2 border-lcd-line bg-lcd-panel p-5">
        <Text className="font-ui text-[16px] font-extrabold text-lcd-text">
          Time&apos;s up. Tap SETTLE in My Bets to ink the result.
        </Text>
      </View>
    )
  if (!entry) return <InkingBeat plates={plates} slow={now - ticket.expiry >= 10} />
  const net = entry.status === 'REFUNDED' ? 0n : BigInt(entry.payout ?? '0') - ticket.stake
  const won = entry.status === 'WON'
  return (
    <View
      className={`w-full items-center rounded-[28px] border-2 border-lcd-line p-5 ${won ? 'bg-lcd-green' : 'bg-lcd-panel'}`}
    >
      <View className="px-3 py-1">
        <Text className={`font-display text-[30px] uppercase ${won ? 'text-lcd-ink' : 'text-lcd-red'}`}>
          {entry.status === 'REFUNDED' ? 'REFUNDED' : won ? 'CALLED IT!' : 'NOT THIS TICK'}
        </Text>
      </View>
      <Text className={`mt-2 font-display text-[40px] ${won ? 'text-lcd-ink' : 'text-lcd-text'}`}>
        {entry.status === 'REFUNDED' ? '±0' : formatPlay(net, { signed: true })} PLAY
      </Text>
    </View>
  )
}
