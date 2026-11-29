/**
 * Up/Down + Range bet flow for the console screens. Same steps as SolgoFeature.placeBet
 * (strike/bounds built from the on-chain Pyth price the program checks, sent through
 * useSendInstructions so the relayer sponsors fees), packaged as a hook.
 */
import { useState } from 'react'
import { findPositionPda } from '@project/anchor'
import { usePlayerWallet as useMobileWallet } from '../../session/use-player-wallet'
import type { RoundTicket } from '../solgo-current-round'
import { errorReason } from './error-reason'
import { useLossLimit } from './loss-limit'
import { playToLamports } from './play-units'
import { rangeBounds, rangeMultiplier, UPDOWN_MULTIPLIER, upDownStrike } from './pricing'
import { usePythPrice } from './use-pyth-price'
import { MODE_UPDOWN, useSolgoProgram } from './use-solgo-program'
import { reportWalletError } from './wallet-errors'
import { connectWithTimeout } from './wallet-request'

export interface ClassicBetInput {
  mode: number
  direction: 0 | 1
  durationSecs: number
  stakePlay: number
  halfWidthBps: number
}

export function useClassicBet() {
  const { account, connect } = useMobileWallet()
  const priceQuery = usePythPrice()
  const { openPositionMutation, configQuery } = useSolgoProgram()
  const limit = useLossLimit()
  const [ticket, setTicket] = useState<RoundTicket | null>(null)
  const [connectError, setConnectError] = useState<unknown>(null)

  const price = priceQuery.data?.price ?? 0
  const offline = priceQuery.isError
  const paused = !!(configQuery.data?.exists && configQuery.data.data.paused)
  const feeBps = configQuery.data?.exists ? Number(configQuery.data.data.feeBps) : 200
  const busy = openPositionMutation.isPending
  const fail = openPositionMutation.error ? errorReason(openPositionMutation.error) : null
  const canBet = !!account && !!price && !offline && !paused && !busy && !limit.locked

  async function connectWallet() {
    setConnectError(null)
    try {
      await connectWithTimeout(() => connect())
    } catch (e) {
      reportWalletError(e, 'connect')
      setConnectError(e)
    }
  }

  function placeBet(input: ClassicBetInput) {
    if (!account || !price || !canBet) return
    const { mode, direction, durationSecs, halfWidthBps } = input
    const stakeLamports = playToLamports(input.stakePlay)
    const nonce = BigInt(Date.now())
    let built: { strike: bigint; lower: bigint; upper: bigint; multiplier: number } | null = null
    openPositionMutation.mutate(
      {
        mode,
        direction,
        build: (onChainPrice) => {
          built =
            mode === MODE_UPDOWN
              ? { strike: upDownStrike(onChainPrice, direction), lower: 0n, upper: 0n, multiplier: UPDOWN_MULTIPLIER }
              : { strike: 0n, ...rangeBounds(onChainPrice, halfWidthBps), multiplier: rangeMultiplier(halfWidthBps, durationSecs) }
          return built
        },
        durationSecs,
        stakeLamports,
        nonce,
      },
      {
        onSuccess: async () => {
          const [position] = await findPositionPda({ user: account.address, nonce })
          if (built)
            setTicket({
              position,
              mode,
              direction,
              ...(built as { strike: bigint; lower: bigint; upper: bigint; multiplier: number }),
              stake: stakeLamports,
              expiry: Math.floor(Date.now() / 1000) + durationSecs,
            })
        },
      },
    )
  }

  return {
    account,
    price,
    priceQuery,
    offline,
    paused,
    feeBps,
    busy,
    fail,
    canBet,
    ticket,
    connectError,
    connectWallet,
    placeBet,
    clear: () => {
      setTicket(null)
      openPositionMutation.reset()
    },
  }
}
