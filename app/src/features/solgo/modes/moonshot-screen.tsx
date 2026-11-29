import { useEffect, useMemo, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import type { Address } from '@solana/kit'
import { fetchMaybePosition, findPositionPda, getOpenMoonshotInstructionAsync } from '@project/anchor'
import { usePlayerWallet as useMobileWallet } from '../../session/use-player-wallet'
import { useQueryClient } from '@tanstack/react-query'
import { useBalanceQuery } from '../../account/data-access/use-balance-query'
import {
  MOONSHOT_CAPS,
  MOONSHOT_LEVERAGES,
  MOONSHOT_LIQ_REMAINING_BPS,
  moonshotLiquidationPrice,
  moonshotValue,
  type MoonshotLeverage,
} from '../data-access/modes'
import { SOL_USD_PUSH_FEED } from '../data-access/pyth-push-feed'
import { useSendInstructions } from '../data-access/use-send-instruction'
import { playResultFx } from '../../console/console-fx'
import { hMedium, hWarn } from './haptic'
import { Sparkline } from './sparkline'
import { C, F, R } from './tokens'
import { formatPlay, formatUsd, mmss, playToLamports } from './units'
import { Card, Chips, Display, ErrorLine, GhsNotice, IndicativeAmount, NoticeLine, Plate, PressButton, Segmented, Stage, Tag, TopBar } from './ui'
import { useConsoleLever, useConsoleLocked, useConsolePress, useConsoleStake, useInConsole } from '../../console/console-context'
import { alreadySettled, useFeeBps, useOnChainPrice, usePositionOutcome, useSettleNow, useWatchPosition } from './use-mode-chain'
import { reportWalletError } from '../data-access/wallet-errors'
import { connectWithTimeout } from '../data-access/wallet-request'

const STAKES = [10, 25, 50, 100, 250]
const DURATIONS = [
  { key: 60, label: '1M' },
  { key: 300, label: '5M' },
  { key: 900, label: '15M' },
]

type Phase = 'setup' | 'launching' | 'live' | 'done'

export function MoonshotScreen({ onBack }: { onBack?: () => void }) {
  const { account, connect, client } = useMobileWallet()
  const send = useSendInstructions()
  const balance = useBalanceQuery()
  const price = useOnChainPrice()
  const fee = useFeeBps()
  const settleNow = useSettleNow()
  const queryClient = useQueryClient()

  const [side, setSide] = useState<'long' | 'short'>('long')
  const [leverage, setLeverage] = useState<MoonshotLeverage>(5)
  const [duration, setDuration] = useState(300)
  const [stakePlay, setStakePlay] = useConsoleStake('moonshot', 25)
  const [phase, setPhase] = useState<Phase>('setup')
  const inConsole = useInConsole()
  const [error, setError] = useState<unknown>(null)
  const [nonce, setNonce] = useState<bigint | undefined>()
  const [now, setNow] = useState(() => Date.now())

  // Ring buffer of recent on-chain prices for the chart.
  const [ring, setRing] = useState<number[]>([])
  useEffect(() => {
    if (!price.data) return
    const next = Number(price.data.price) * 10 ** price.data.exponent
    // eslint-disable-next-line react-hooks/set-state-in-effect -- accumulating a history of an external feed
    setRing((r) => [...r, next].slice(-90))
  }, [price.dataUpdatedAt, price.data])
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [])

  const exponent = price.data?.exponent ?? -8
  const live = price.data?.price
  const direction: 0 | 1 = side === 'long' ? 0 : 1
  const feeBps = fee.data?.feeBps ?? 200
  const stake = playToLamports(stakePlay)

  const watch = useWatchPosition(account?.address, phase === 'live' || phase === 'done' ? nonce : undefined)
  const pos = watch.data?.position ?? null
  const closed = watch.data ? watch.data.position === null : false
  const outcome = usePositionOutcome(watch.data?.address, phase === 'live' && closed)
  const settled = outcome.data?.settled
  const refunded = outcome.data?.refunded

  // Cache the last seen position so the live view survives the account closing.
  const [lastPos, setLastPos] = useState(pos)
  if (pos && pos !== lastPos) setLastPos(pos)
  const p = pos ?? lastPos

  useEffect(() => {
    if (phase === 'live' && closed && (settled || refunded)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to the position account closing on chain
      setPhase('done')
      if (settled) playResultFx(p ? settled.payout > p.stake : settled.payout > 0n)
      else hWarn()
    }
  }, [phase, closed, settled, refunded])

  const entry = phase === 'setup' || phase === 'launching' ? live : p?.strike
  const lev = (p ? (p.ext[0] as MoonshotLeverage) : leverage) as MoonshotLeverage
  const dir: 0 | 1 = p ? (p.direction as 0 | 1) : direction
  const liqPrice = entry !== undefined ? moonshotLiquidationPrice(entry, lev, dir) : undefined
  const valueNow = useMemo(() => {
    if (!p || live === undefined) return null
    return moonshotValue({ stake: p.stake, entry: p.strike, price: live, leverage: lev, direction: dir })
  }, [p, live, lev, dir])
  const pnl = valueNow && p ? valueNow.value - p.stake : 0n
  const pnlPct = p && p.stake > 0n ? Number((pnl * 10_000n) / p.stake) / 100 : 0
  const secsLeft = p ? Number(p.expiry) - now / 1000 : 0
  const expired = !!p && secsLeft <= 0

  const cap = MOONSHOT_CAPS[leverage]
  const capNeedsPct = ((cap - 10_000) / leverage) / 100 // % move for the max payout
  const liqMovePct = (10_000 - MOONSHOT_LIQ_REMAINING_BPS) / leverage / 100
  const maxPayout = (stake * BigInt(cap)) / 10_000n

  async function onLaunch() {
    setError(null)
    if (!account) {
      try {
        await connectWithTimeout(() => connect())
      } catch (e) {
        reportWalletError(e, 'connect')
        setError(e)
      }
      return
    }
    try {
      setPhase('launching')
      const n = BigInt(Date.now())
      const [position] = await findPositionPda({ user: account.address, nonce: n })
      try {
        await send(async (user) => [
          await getOpenMoonshotInstructionAsync({
            user,
            position,
            priceUpdate: SOL_USD_PUSH_FEED,
            assetIndex: 0,
            direction,
            leverage,
            durationSecs: BigInt(duration),
            stake,
            nonce: n,
          }),
        ])
      } catch (e) {
        const acc = await fetchMaybePosition(client.rpc, position).catch(() => null)
        if (!acc || !acc.exists) throw e
      }
      setNonce(n)
      void queryClient.invalidateQueries({ queryKey: ['balance'] })
      setPhase('live')
    } catch (e) {
      setError(e)
      setPhase('setup')
    }
  }

  function reset() {
    setNonce(undefined)
    setLastPos(null)
    setError(null)
    setPhase('setup')
  }

  const user: Address | undefined = account?.address
  const canSettle = phase === 'live' && !!user && nonce !== undefined && !closed && (expired || !!valueNow?.liquidated)
  const doSettle = () => {
    if (user && nonce !== undefined) {
      hMedium()
      settleNow.mutate({ user, nonce }, { onError: () => {} })
    }
  }

  // Console (spec §2): latched lever ▲ LONG / ▼ SHORT (no neutral), stake on the dial, PressBar via PressButton.
  useConsoleLocked(phase === 'launching' || (phase === 'live' && !canSettle))
  useConsoleLever({ kind: 'latched', value: side === 'long' ? 'up' : 'down', onChange: (p) => (p === 'neutral' ? undefined : setSide(p === 'up' ? 'long' : 'short')) })
  useConsolePress(phase === 'live' && !canSettle ? { label: 'LOCKED IN', pill: mmss(Math.max(0, secsLeft)), disabled: true } : null)

  const lines = [
    ...(entry !== undefined ? [{ value: Number(entry) * 10 ** exponent, label: `ENTRY ${formatUsd(entry, exponent)}`, color: C.matchaCream }] : []),
    ...(liqPrice !== undefined ? [{ value: Number(liqPrice) * 10 ** exponent, label: `LIQUIDATED ${formatUsd(liqPrice, exponent)}`, color: C.firecrackerRed }] : []),
  ]

  const dock =
    phase === 'setup' || phase === 'launching' ? (
      <>
        <NoticeLine>{`SETTLES ON THE PYTH PRICE · MAX PAYOUT ${cap / 10_000}X · NO CASH VALUE`}</NoticeLine>
        <PressButton
          label={account ? `LAUNCH ${side.toUpperCase()}` : 'CONNECT WALLET'}
          pill={account ? `${stakePlay} PLAY` : undefined}
          busy={phase === 'launching'}
          onPress={onLaunch}
          a11y={`Launch ${side}, ${leverage}x leverage, stake ${stakePlay} play`}
        />
      </>
    ) : phase === 'live' ? (
      canSettle ? (
        <PressButton
          label={valueNow?.liquidated && !expired ? 'SETTLE EARLY' : 'SETTLE NOW'}
          pill={valueNow?.liquidated && !expired ? 'LIQUIDATED' : 'EXPIRED'}
          busy={settleNow.isPending}
          onPress={doSettle}
        />
      ) : null
    ) : (
      <PressButton label="RUN IT BACK" onPress={reset} />
    )

  return (
    <Stage dock={dock}>
      <TopBar title="MOONSHOT" onBack={onBack} balance={balance.data ?? null} right={inConsole ? <Text style={[mono, { textAlign: 'right', color: side === 'long' ? C.inkBlack : C.firecrackerRed }]}>{side === 'long' ? 'LEVER ▲ LONG' : 'LEVER ▼ SHORT'}</Text> : undefined} />

      {phase === 'setup' || phase === 'launching' ? (
        <View style={{ gap: 12 }}>
          {inConsole ? null : <Segmented value={side} onChange={setSide} disabled={phase === 'launching'} items={[{ key: 'long', label: '▲ LONG' }, { key: 'short', label: '▼ SHORT' }]} />}
          <ChartCard points={ring} lines={lines} live={live} exponent={exponent} title="SOL/USD · ON-CHAIN PYTH" foot={`LIQUIDATED AT ${side === 'long' ? '−' : '+'}${liqMovePct.toFixed(2)}% · MAX PAYOUT AT ${side === 'long' ? '+' : '−'}${capNeedsPct.toFixed(2)}%`} />
          <Card>
            <Tag>LEVERAGE · MAX PAYOUT</Tag>
            <View style={{ marginTop: 8 }}>
              <Chips
                items={MOONSHOT_LEVERAGES.map((l) => ({ key: l, label: `${l}X`, sub: `MAX ${MOONSHOT_CAPS[l] / 10_000}X` }))}
                value={leverage}
                onChange={(v) => setLeverage(v as MoonshotLeverage)}
                disabled={phase === 'launching'}
              />
            </View>
            <Tag style={{ marginTop: 12 }}>WINDOW</Tag>
            <View style={{ marginTop: 8 }}>
              <Chips items={DURATIONS} value={duration} onChange={setDuration} disabled={phase === 'launching'} />
            </View>
            {inConsole ? null : (
              <>
                <Tag style={{ marginTop: 12 }}>STAKE · PLAY</Tag>
                <View style={{ marginTop: 8 }}>
                  <Chips items={STAKES.map((s) => ({ key: s, label: String(s) }))} value={stakePlay} onChange={setStakePlay} disabled={phase === 'launching'} />
                </View>
              </>
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
              <Text style={mono}>{`STAKE ${stakePlay} PLAY`}</Text>
              <Text style={mono}>{`MAX WIN PAYS ${formatPlay(maxPayout)} PLAY`}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
              <Text style={mono}>= {(Number(stake) / 1e9).toFixed(3)} DEVNET SOL</Text>
              <IndicativeAmount play={stakePlay} />
            </View>
            <Text style={[mono, { marginTop: 8, opacity: 0.7 }]}>{`PAYOUT = STAKE × (1 ± ${leverage} × MOVE), CAPPED AT ${cap / 10_000}X. FEE ${feeBps / 100}% OF PROFIT ONLY.`}</Text>
          </Card>
          <GhsNotice />
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <ChartCard points={ring} lines={lines} live={live} exponent={exponent} title={`SOL/USD · ${p ? (p.direction === 0 ? 'LONG' : 'SHORT') : ''} ${lev}X`} foot={p ? `ENTRY ${formatUsd(p.strike, exponent)} · LIQUIDATED AT ${liqPrice !== undefined ? formatUsd(liqPrice, exponent) : '—'}` : 'WAITING FOR POSITION…'} />
          {phase === 'live' && p ? (
            <Plate>
              <Card>
                <Tag>LIVE P&L (BEFORE FEE)</Tag>
                <Display size={56} color={pnl >= 0n ? C.matchaInk : C.redInk}>{`${formatPlay(pnl, true)} PLAY`}</Display>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <Text style={mono}>{`${pnlPct >= 0 ? '▲ +' : '▼ '}${pnlPct.toFixed(1)}% OF STAKE`}</Text>
                  <Text style={mono}>{`VALUE ${valueNow ? formatPlay(valueNow.value) : '—'} / STAKE ${formatPlay(p.stake)}`}</Text>
                </View>
                {valueNow?.liquidated ? (
                  <Text style={[mono, { marginTop: 8, color: C.redInk }]}>LIQUIDATED. SETTLE NOW TO CLOSE THE POSITION.</Text>
                ) : null}
                <View style={{ alignItems: 'center', marginTop: 12 }}>
                  <Tag>{expired ? 'SETTLING…' : 'SETTLES IN'}</Tag>
                  <Display size={56}>{mmss(secsLeft)}</Display>
                </View>
              </Card>
            </Plate>
          ) : null}
          {phase === 'done' && p ? (
            <View style={{ alignItems: 'center', gap: 6 }}>
              <View style={{ backgroundColor: settled && settled.payout > p.stake ? C.matchaCream : C.boneWhite, borderRadius: R.md, borderWidth: 3, borderColor: C.inkBlack, paddingHorizontal: 18, paddingVertical: 10, transform: [{ rotate: '-4deg' }] }}>
                <Display size={34} color={settled && settled.payout > p.stake ? C.inkBlack : C.firecrackerRed}>
                  {refunded ? 'REFUNDED' : settled && settled.payout === 0n ? 'LIQUIDATED' : settled && settled.payout > p.stake ? 'MOONED!' : 'CLOSED'}
                </Display>
              </View>
              <Display size={44} color={C.boneWhite}>{`${formatPlay((settled?.payout ?? (refunded ? p.stake : 0n)) - p.stake, true)} PLAY`}</Display>
              <Text style={mono}>{`PAYOUT ${formatPlay(settled?.payout ?? (refunded ? p.stake : 0n))} · STAKE ${formatPlay(p.stake)}`}</Text>
            </View>
          ) : null}
        </View>
      )}
      <View style={{ marginTop: 10 }}>
        <ErrorLine error={error ?? (settleNow.error && !alreadySettled(settleNow.error) ? settleNow.error : null)} />
      </View>
    </Stage>
  )
}

function ChartCard({ points, lines, live, exponent, title, foot }: { points: number[]; lines: { value: number; label: string; color: string }[]; live?: bigint; exponent: number; title: string; foot: string }) {
  const [w, setW] = useState(0)
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
        <Text style={[mono, { color: C.inkBlack }]}>{title}</Text>
        <Text style={[mono, { color: C.inkBlack }]}>{live !== undefined ? `$${formatUsd(live, exponent)}` : '…'}</Text>
      </View>
      {w > 0 ? <Sparkline points={points} lines={lines} width={w} height={w > 320 ? 150 : 140} /> : null}
      <Text style={[mono, { marginTop: 6 }]}>{foot}</Text>
    </View>
  )
}

const mono = { fontFamily: F.mono, fontSize: 11, fontWeight: '700' as const, letterSpacing: 0.9, color: C.inkBlack }
