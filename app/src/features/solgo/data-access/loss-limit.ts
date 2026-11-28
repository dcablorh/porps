/**
 * Daily loss limit (responsible play). Enforced in the single send path, so every mode
 * (Up/Down, Range, Lucky, Moonshot) is covered; Arcade has no stake and stays open.
 *
 * used = net PLAY lost since 00:00 Accra (UTC+0, no DST) from settled history
 *      + stake currently at risk in live positions.
 * Locked when used >= limit until the next 00:00. Lowering the limit applies at once,
 * raising it takes effect after 24h (see player-prefs.setLossLimit).
 *
 * Settled history comes from the relayer's event index; without a relayer only live stakes count.
 */
import type { Instruction } from '@solana/kit'
import {
  getOpenLuckyDiscriminatorBytes,
  getOpenMoonshotDiscriminatorBytes,
  getOpenPositionDiscriminatorBytes,
  SOLGO_PROGRAM_ADDRESS,
} from '@project/anchor'
export { dayStartMs, LossLimitReached, realizedLossLamports } from './loss-limit-core'
import { realizedLossLamports } from './loss-limit-core'
import { useEffect, useMemo } from 'react'
import { dayStartMs, DAY_MS, LossLimitReached } from './loss-limit-core'
import { LAMPORTS_PER_PLAY } from './play-units'
import { effectiveLimitPlay, usePrefsState } from './player-prefs'
import { useBetHistory } from './use-bet-history'
import { useSolgoPositions } from './use-solgo-positions'

export const lamportsToPlay = (l: bigint) => Number(l) / Number(LAMPORTS_PER_PLAY)

export interface LossLimitStatus {
  limitPlay: number
  usedPlay: number
  locked: boolean
  /** unix ms of the next 00:00 Accra */
  unlocksAt: number
  pendingRaise?: { value: number; effectiveAt: number }
}

/** Last computed status, readable outside React (the send guard). null = not known yet: allow. */
let snapshot: { usedPlay: number } | null = null

export function useLossLimit(): LossLimitStatus {
  const { pendingLimit } = usePrefsState()
  const limitPlay = effectiveLimitPlay()
  const history = useBetHistory()
  const positions = useSolgoPositions()
  const usedPlay = useMemo(() => {
    // eslint-disable-next-line react-hooks/purity -- the daily window is relative to now; recomputed when history/positions change
    const now = Date.now()
    const realized = realizedLossLamports(history.data ?? [], now)
    const atRisk = (positions.data ?? []).reduce((a, p) => a + p.stake, 0n)
    return lamportsToPlay(realized + atRisk)
  }, [history.data, positions.data])
  useEffect(() => {
    snapshot = { usedPlay }
  }, [usedPlay])
  return {
    limitPlay,
    usedPlay,
    locked: usedPlay >= limitPlay,
    // eslint-disable-next-line react-hooks/purity -- wall-clock time is the point here
    unlocksAt: dayStartMs(Date.now()) + DAY_MS,
    pendingRaise: pendingLimit,
  }
}

const OPENS = [
  getOpenPositionDiscriminatorBytes(),
  getOpenMoonshotDiscriminatorBytes(),
  getOpenLuckyDiscriminatorBytes(),
]
const isOpen = (ix: Instruction) =>
  ix.programAddress === SOLGO_PROGRAM_ADDRESS &&
  !!ix.data &&
  OPENS.some((d) => d.every((b, i) => (ix.data as Uint8Array)[i] === b))

/** Throws LossLimitReached when the transaction opens a staked position and today's limit is used up. */
export function assertWithinLossLimit(instructions: readonly Instruction[]) {
  if (!snapshot || !instructions.some(isOpen)) return
  const limit = effectiveLimitPlay()
  if (snapshot.usedPlay >= limit) throw new LossLimitReached(Math.round(snapshot.usedPlay), limit)
}
