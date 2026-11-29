import { useCallback, useEffect, useRef, useState } from 'react'
import { Animated, Easing, Text, View } from 'react-native'
import type { Address, Signature } from '@solana/kit'
import {
  fetchMaybePosition,
  findPositionPda,
  getOpenLuckyInstructionAsync,
  getRevealLuckyInstruction,
  type Position,
} from '@project/anchor'
import { usePlayerWallet as useMobileWallet } from '../../session/use-player-wallet'
import { useQueryClient } from '@tanstack/react-query'
import { useBalanceQuery } from '../../account/data-access/use-balance-query'
import {
  createLuckySecret,
  LUCKY_MAX_MULTIPLIER,
  LUCKY_MIN_DURATION_SECS,
  LUCKY_REVEAL_WINDOW_SECS,
  LUCKY_TABLE,
  luckyCommitment,
} from '../data-access/modes'
import { SOL_USD_PUSH_FEED } from '../data-access/pyth-push-feed'
import { eventsForSignature } from '../data-access/solgo-events'
import { useSendInstructions } from '../data-access/use-send-instruction'
import { playResultFx } from '../../console/console-fx'
import { hSuccess, hWarn } from './haptic'
import { fromHex, listPendingLucky, removePendingLucky, savePendingLucky, toHex } from './lucky-secret-store'
import { LuckyWheel, type WheelHandle } from './lucky-wheel'
import { C, F, R } from './tokens'
import { formatPlay, formatUsd, mmss, playToLamports } from './units'
import { Card, Chips, Display, ErrorLine, GhsNotice, IndicativeAmount, NoticeLine, Pill, Plate, PressButton, Segmented, Stage, Tag, TopBar } from './ui'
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
/** Wait before the reveal so the SlotHashes entry is strictly after the commit slot. */
const REVEAL_DELAY_MS = 2_000
/** Design: keep looping; say "still confirming" at 20s; stop at the 30s on-chain reveal window. */
const CONFIRM_NOTICE_MS = 20_000
const REVEAL_WINDOW_MS = 30_000

type Phase = 'setup' | 'committing' | 'revealing' | 'landing' | 'live' | 'pending' | 'done'

interface Spin {
  user: Address
  nonce: bigint
  position: Address
  secret: Uint8Array
  revealSig?: Signature
}
interface Ticket {
  index: number
  strike: bigint
  multiplier: bigint
  direction: number
  stake: bigint
  expiry: bigint
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function LuckyScreen({ onBack }: { onBack?: () => void }) {
  const { account, connect, client } = useMobileWallet()
  const send = useSendInstructions()
  const balance = useBalanceQuery()
  const price = useOnChainPrice()
  const fee = useFeeBps()
  const settleNow = useSettleNow()
  const queryClient = useQueryClient()
  const wheel = useRef<WheelHandle>(null)
  const [stamp] = useState(() => new Animated.Value(0))

  // Console: Lucky plays the 25 PLAY chip only (StakeDial locked at 25), no re-spin fee.
  const [stakePlay, setStakePlay] = useConsoleStake('lucky', 25)
  const inConsole = useInConsole()
  const [direction, setDirection] = useState<'up' | 'down'>('up')
  const [duration, setDuration] = useState(60)
  const [phase, setPhase] = useState<Phase>('setup')
  const [spin, setSpin] = useState<Spin | null>(null)
  const [ticket, setTicket] = useState<Ticket | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const exponent = price.data?.exponent ?? -8
  const feeBps = fee.data?.feeBps ?? 200

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [])

  const watch = useWatchPosition(phase === 'live' || phase === 'done' ? spin?.user : undefined, spin?.nonce)
  const closed = watch.data ? watch.data.position === null : false
  const outcome = usePositionOutcome(spin?.position, phase === 'live' && closed)
  const settled = outcome.data?.settled
  const refunded = outcome.data?.refunded

  useEffect(() => {
    if (phase === 'live' && closed && (settled || refunded)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to the position account closing on chain
      setPhase('done')
      if (settled) playResultFx(!!settled.won)
      else hWarn()
    }
  }, [phase, closed, settled, refunded])

  const revealAndLand = useCallback(
    async (sp: Spin, startedAt: number) => {
      setPhase('revealing')
      wheel.current?.loop()
      const confirming = setTimeout(
        () => setNotice('STILL CONFIRMING · THE WHEEL KEEPS TURNING UNTIL THE CHAIN ANSWERS'),
        Math.max(0, CONFIRM_NOTICE_MS - (Date.now() - startedAt)),
      )
      try {
        await sleep(Math.max(0, REVEAL_DELAY_MS - (Date.now() - startedAt)))
        let sig: Signature | null = null
        let lastErr: unknown = null
        // RevealTooEarly can happen if the cluster is slow; retry inside the 30s on-chain window.
        while (Date.now() - startedAt < REVEAL_WINDOW_MS) {
          try {
            sig = await send((revealer) => [getRevealLuckyInstruction({ revealer, position: sp.position, nonce: sp.nonce, secret: sp.secret })])
            break
          } catch (e) {
            lastErr = e
            if (!/RevealTooEarly|no slot hash/i.test(e instanceof Error ? e.message : String(e))) break
            await sleep(1_500)
          }
        }
        if (!sig) throw lastErr ?? new Error('reveal failed')
        sp.revealSig = sig

        // Read the result from the LuckyRevealed event; fall back to the position account.
        let index = -1
        let strike = 0n
        let multiplier = 0n
        const ev = (await eventsForSignature(client.rpc as never, sig)).find((e) => e.kind === 'revealed')
        const acc = await fetchMaybePosition(client.rpc, sp.position)
        const pos: Position | null = acc.exists ? acc.data : null
        if (ev && ev.kind === 'revealed') {
          index = ev.data.tableIndex
          strike = ev.data.strike
          multiplier = ev.data.multiplier
        } else if (pos) {
          strike = pos.strike
          multiplier = pos.multiplier
          index = LUCKY_TABLE.findIndex((r) => BigInt(r.multiplier) === multiplier)
        }
        if (index < 0 || !pos) throw new Error('could not read the revealed result')

        clearTimeout(confirming)
        setNotice(null)
        setPhase('landing')
        await wheel.current?.land(index)
        await removePendingLucky(sp.position)
        setTicket({ index, strike, multiplier, direction: pos.direction, stake: pos.stake, expiry: pos.expiry })
        stamp.setValue(0)
        Animated.timing(stamp, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(2)), useNativeDriver: true }).start()
        hSuccess()
        setPhase('live')
      } catch (e) {
        clearTimeout(confirming)
        wheel.current?.reset()
        setError(e)
        // Secret stays in SecureStore: the player can retry the reveal until the on-chain window closes.
        // Truthful copy: the program forfeits a spin that is never revealed (the keeper settles it as a loss).
        setNotice(
          Date.now() - startedAt >= REVEAL_WINDOW_MS
            ? 'SPIN TIMED OUT AT 30S · UNREVEALED SPINS DO NOT PAY OUT · SEE MY BETS'
            : 'REVEAL DID NOT LAND. YOUR SPIN IS SAFE. TAP RETRY REVEAL BEFORE THE 30S WINDOW ENDS.',
        )
        setPhase('pending')
      }
    },
    [client, send, stamp],
  )

  async function onSpin() {
    setError(null)
    setNotice(null)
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
      setPhase('committing')
      const nonce = BigInt(Date.now())
      const secret = createLuckySecret()
      const user = account.address
      const commitment = await luckyCommitment(secret, user, nonce)
      const [position] = await findPositionPda({ user, nonce })
      // Persist the secret BEFORE the commit tx so a crash can never lose it.
      const sp: Spin = { user, nonce, position, secret }
      await savePendingLucky({ user, nonce: nonce.toString(), position, secretHex: toHex(secret), savedAt: Date.now() })
      setSpin(sp)
      try {
        await send(async (signer) => [
          await getOpenLuckyInstructionAsync({
            user: signer,
            position,
            priceUpdate: SOL_USD_PUSH_FEED,
            assetIndex: 0,
            direction: direction === 'up' ? 0 : 1,
            commitment,
            durationSecs: BigInt(duration),
            stake: playToLamports(stakePlay),
            nonce,
          }),
        ])
      } catch (e) {
        // The commit may still have landed (wallet submits); only drop the secret if the position doesn't exist.
        const acc = await fetchMaybePosition(client.rpc, position).catch(() => null)
        if (!acc || !acc.exists) {
          await removePendingLucky(position)
          throw e
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['balance'] })
      await revealAndLand(sp, Date.now())
    } catch (e) {
      wheel.current?.reset()
      setError(e)
      setPhase('setup')
    }
  }

  async function onRetryReveal() {
    if (!spin) return
    setError(null)
    setNotice(null)
    await revealAndLand(spin, Date.now() - REVEAL_DELAY_MS)
  }

  // Resume: a secret still in SecureStore means a commit that was never revealed.
  useEffect(() => {
    if (!account || phase !== 'setup') return
    let cancelled = false
    ;(async () => {
      const pending = (await listPendingLucky()).filter((p) => p.user === account.address)
      for (const p of pending) {
        const acc = await fetchMaybePosition(client.rpc, p.position).catch(() => null)
        if (cancelled || !acc) return
        const alive = acc.exists && acc.data.status === 4 && Date.now() / 1000 <= Number(acc.data.openedAt) + LUCKY_REVEAL_WINDOW_SECS
        if (!alive) {
          await removePendingLucky(p.position)
          if (acc.exists && acc.data.status === 4) setNotice('A PREVIOUS SPIN WAS NEVER REVEALED IN TIME AND WAS FORFEIT.')
          continue
        }
        const sp: Spin = { user: p.user, nonce: BigInt(p.nonce), position: p.position, secret: fromHex(p.secretHex) }
        setSpin(sp)
        setNotice('RESUMING YOUR LAST SPIN…')
        await revealAndLand(sp, Date.now() - REVEAL_DELAY_MS)
        return
      }
    })().catch(() => {})
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.address])

  function reset() {
    wheel.current?.reset()
    setSpin(null)
    setTicket(null)
    setError(null)
    setNotice(null)
    setPhase('setup')
  }

  const stakeLamports = playToLamports(stakePlay)
  const busy = phase === 'committing' || phase === 'revealing' || phase === 'landing'
  const secsLeft = ticket ? Number(ticket.expiry) - now / 1000 : 0
  const expired = !!ticket && secsLeft <= 0
  const nowPrice = price.data ? formatUsd(price.data.price, exponent) : '—'
  const payLamports = ticket ? (ticket.stake * ticket.multiplier * BigInt(10_000 - feeBps)) / 10_000n / 10_000n : 0n
  const paid: bigint = settled?.payout ?? (refunded ? (ticket?.stake ?? 0n) : 0n)
  const isUp = ticket ? ticket.direction === 0 : direction === 'up'

  const hubLabel = phase === 'committing' ? 'COMMIT…' : phase === 'revealing' ? 'SPIN…' : phase === 'landing' ? '' : 'SPIN'
  const canStart = (phase === 'setup' || phase === 'done') && !busy

  // Console (spec §2): lever pull ▼ = SPIN (or SPIN AGAIN), ▲ is a gentle bump; PressBar mirrors the phases.
  useConsoleLocked(busy || (phase === 'live' && !expired))
  useConsoleLever({
    kind: 'momentary',
    onFire: (p) => {
      if (p === 'up') return hWarn()
      if (phase === 'setup' && canStart) void onSpin()
      else if (phase === 'done') reset()
      else hWarn()
    },
  })
  useConsolePress(
    phase === 'committing'
      ? { label: 'OPENING…', busy: true }
      : phase === 'revealing'
        ? { label: 'SPINNING…', pill: 'LOOPS TILL REVEAL', disabled: true }
        : phase === 'landing'
          ? { label: 'LANDING…', disabled: true }
          : phase === 'live' && !expired
            ? { label: 'LOCKED IN', pill: mmss(Math.max(0, secsLeft)), disabled: true }
            : null,
  )

  const dock =
    phase === 'setup' ? (
      <>
        <NoticeLine>{`COMMIT NOW · REVEAL IN ~2S · WIN UP TO ${LUCKY_MAX_MULTIPLIER / 10_000}X · DEVNET PLAY CREDITS`}</NoticeLine>
        <PressButton label={account ? 'SPIN' : 'CONNECT WALLET'} pill={account ? `${stakePlay} PLAY · ${duration / 60}M ROUND` : undefined} onPress={onSpin} a11y={`Spin, stake ${stakePlay} play, ${duration / 60} minute round`} />
      </>
    ) : phase === 'pending' ? (
      <PressButton label="RETRY REVEAL" onPress={onRetryReveal} />
    ) : phase === 'done' ? (
      <PressButton label="SPIN AGAIN" onPress={reset} tone="yellow" />
    ) : phase === 'live' && expired && !closed ? (
      <PressButton label="SETTLE NOW" pill="KEEPER IS LATE" busy={settleNow.isPending} onPress={() => spin && settleNow.mutate({ user: spin.user, nonce: spin.nonce }, { onError: () => {} })} />
    ) : null

  return (
    <Stage dock={dock}>
      <TopBar title="LUCKY" onBack={onBack} balance={balance.data ?? null} right={inConsole ? <Text style={[mono, { textAlign: 'right' }]}>{phase === 'setup' ? `STAKE ${stakePlay} PLAY` : phase.toUpperCase()}</Text> : undefined} />
      {inConsole ? null : (
        <>
          <Display size={30} style={{ textAlign: 'center' }}>
            THE WHEEL PICKS THE CALL.
          </Display>
          <Display size={30} color={C.hiVisYellow} style={{ textAlign: 'center', marginBottom: 14 }}>
            YOU PICK THE NERVE.
          </Display>
        </>
      )}

      {/* Console: wheel 300 → 260dp (spec §6 frame 07). */}
      <View style={inConsole ? { transform: [{ scale: 260 / 300 }], marginVertical: -22 } : undefined}>
        <LuckyWheel ref={wheel} hubLabel={hubLabel} hubDisabled={!canStart} onPressHub={canStart && phase === 'setup' ? onSpin : undefined} />
      </View>
      <NoticeLine center color={C.inkBlack}>
        {inConsole ? 'PULL THE LEVER DOWN TO SPIN · SPRINGS BACK' : 'OUTER = PAYOUT · INNER = STRIKE VS NOW'}
      </NoticeLine>

      {phase === 'setup' ? (
        <View style={{ marginTop: 14, gap: 12 }}>
          <Card>
            <Tag>YOUR CALL</Tag>
            <View style={{ marginTop: 8 }}>
              <Segmented dark={false} value={direction} onChange={setDirection} items={[{ key: 'up', label: '▲ ABOVE' }, { key: 'down', label: '▼ BELOW' }]} />
            </View>
            <Tag style={{ marginTop: 12 }}>ROUND</Tag>
            <View style={{ marginTop: 8 }}>
              <Chips items={DURATIONS.map((d) => ({ key: d.key, label: d.label, disabled: d.key < LUCKY_MIN_DURATION_SECS }))} value={duration} onChange={setDuration} />
            </View>
            {inConsole ? null : (
              <>
                <Tag style={{ marginTop: 12 }}>STAKE · PLAY</Tag>
                <View style={{ marginTop: 8 }}>
                  <Chips items={STAKES.map((p) => ({ key: p, label: String(p) }))} value={stakePlay} onChange={setStakePlay} />
                </View>
              </>
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
              <Text style={mono}>= {(Number(stakeLamports) / 1e9).toFixed(3)} DEVNET SOL</Text>
              <IndicativeAmount play={stakePlay} />
            </View>
          </Card>
          <GhsNotice />
        </View>
      ) : null}

      {(phase === 'committing' || phase === 'revealing' || phase === 'landing') && (
        <Text style={[mono, { textAlign: 'center', marginTop: 14, color: C.inkBlack }]}>
          {phase === 'committing' ? 'COMMITTING YOUR SEED ON-CHAIN…' : phase === 'revealing' ? 'REVEALING… THE WHEEL LANDS ONLY ON THE ON-CHAIN RESULT.' : 'LANDING…'}
        </Text>
      )}

      {notice ? <Text style={[mono, { textAlign: 'center', marginTop: 12, color: C.inkBlack }]}>{notice}</Text> : null}
      <View style={{ marginTop: 10 }}>
        <ErrorLine error={error} />
      </View>

      {ticket && (phase === 'live' || phase === 'done') ? (
        <View style={{ marginTop: 16 }}>
          <Plate color={C.magentaPunch}>
            <Card bg={C.boneWhite} style={{ paddingTop: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Tag>YOUR LUCKY CALL</Tag>
                <Tag>{`SEED ${spin ? toHex(spin.secret).slice(0, 4).toUpperCase() : ''}…${spin ? toHex(spin.secret).slice(-3).toUpperCase() : ''} ✓`}</Tag>
              </View>
              <Display size={36} style={{ marginTop: 6 }}>{`SOL ${isUp ? 'ABOVE' : 'BELOW'}`}</Display>
              <Display size={56}>{`$${formatUsd(ticket.strike, exponent)}`}</Display>
              <Text style={[mono, { marginTop: 6 }]}>{`NOW ${nowPrice} · OFFSET ${(LUCKY_TABLE[ticket.index]?.offsetBps ?? 0) / 100}% · IN ${mmss(secsLeft)}`}</Text>
              <Animated.View style={{ position: 'absolute', right: 12, top: 28, transform: [{ rotate: '-8deg' }, { scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [1.4, 1] }) }], opacity: stamp, borderWidth: 4, borderColor: C.magentaPunch, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 2 }}>
                <Display size={40} color={C.magentaPunch}>{`${Number(ticket.multiplier) / 10_000}X`}</Display>
              </Animated.View>
              <View style={{ borderTopWidth: 2, borderStyle: 'dashed', borderColor: C.inkBlack, marginTop: 12, paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
                <View>
                  <Tag>STAKE</Tag>
                  <Display size={24}>{`${formatPlay(ticket.stake)} PLAY`}</Display>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Tag>PAYS (AFTER {feeBps / 100}% FEE)</Tag>
                  <Display size={24}>{`${formatPlay(payLamports)} PLAY`}</Display>
                </View>
              </View>
            </Card>
          </Plate>

          {phase === 'live' ? (
            <View style={{ marginTop: 18, alignItems: 'center' }}>
              <Tag color={C.inkBlack}>{expired ? 'SETTLING…' : 'SETTLES IN'}</Tag>
              <Display size={72} style={{ marginVertical: 4 }}>{mmss(secsLeft)}</Display>
              {price.data ? (
                <Tag color={C.inkBlack}>
                  {Number(price.data.price) > Number(ticket.strike) === isUp ? (isUp ? '▲ WINNING' : '▼ WINNING') : '… NOT YET'}
                </Tag>
              ) : null}
              <ErrorLine error={settleNow.error && !alreadySettled(settleNow.error) ? settleNow.error : null} />
            </View>
          ) : (
            <View style={{ marginTop: 18, alignItems: 'center', gap: 6 }}>
              <View style={{ backgroundColor: settled?.won ? C.matchaCream : C.boneWhite, borderRadius: R.md, borderWidth: 3, borderColor: C.inkBlack, paddingHorizontal: 18, paddingVertical: 10, transform: [{ rotate: '-4deg' }] }}>
                <Display size={34} color={settled?.won ? C.inkBlack : C.firecrackerRed}>{refunded ? 'REFUNDED' : settled?.won ? 'CALLED IT!' : 'NOT THIS TICK'}</Display>
              </View>
              <Display size={44} color={settled?.won ? C.inkBlack : C.boneWhite}>{`${formatPlay(paid - ticket.stake, true)} PLAY`}</Display>
              <Text style={mono}>{`PAYOUT ${formatPlay(paid)} · STAKE ${formatPlay(ticket.stake)}`}</Text>
            </View>
          )}
        </View>
      ) : null}
    </Stage>
  )
}

const mono = { fontFamily: F.mono, fontSize: 11, fontWeight: '700' as const, letterSpacing: 0.9, color: C.inkBlack }
