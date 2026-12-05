import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Address } from '@solana/kit'
import {
  fetchMaybeConfig,
  findConfigPda,
  findPositionPda,
  getInitializeInstructionAsync,
  getOpenPositionInstructionAsync,
  getRefundExpiredInstructionAsync,
  getSettlePositionInstructionAsync,
  SOLGO_PROGRAM_ADDRESS,
} from '@project/anchor'
import { usePlayerWallet as useMobileWallet } from '../../session/use-player-wallet'
import { rememberNonce, resolvePositionNonce } from './position-nonce'
import { fetchPushFeedPrice, SOL_USD_PUSH_FEED } from './pyth-push-feed'
import { useSendInstructions } from './use-send-instruction'

export const MODE_UPDOWN = 0
export const MODE_RANGE = 1

const UNPINNED = '11111111111111111111111111111111'

export interface OpenParams {
  mode: number
  direction: 0 | 1
  /** Build strike / bounds / multiplier from the on-chain Pyth price (raw feed units). */
  build: (onChainPrice: bigint) => { strike: bigint; lower: bigint; upper: bigint; multiplier: number }
  durationSecs: number
  stakeLamports: bigint
  nonce: bigint
}

/** Position to settle/refund by hand (fallback when the keeper is not running). */
export interface SettleParams {
  user: Address
  position: Address
  assetIndex: number
}

// UpDown / Range plus manual settle & refund. Transactions go through
// useSendInstructions, so they are fee-sponsored when the relayer is configured.
export function useSolgoProgram() {
  const { account, chain, client } = useMobileWallet()
  const send = useSendInstructions()
  const queryClient = useQueryClient()

  const configQuery = useQuery({
    queryKey: ['solgo-config', chain],
    queryFn: async () => {
      const [configPda] = await findConfigPda()
      return fetchMaybeConfig(client.rpc, configPda)
    },
    enabled: !!client,
  })

  /** The price account the program expects for an asset: its pin, else the SOL/USD push feed. */
  function priceAccountFor(assetIndex: number): Address {
    const pinned = configQuery.data?.exists ? configQuery.data.data.assets[assetIndex]?.pythFeed : undefined
    return pinned && pinned !== UNPINNED ? pinned : SOL_USD_PUSH_FEED
  }

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['solgo-config', chain] }),
      queryClient.invalidateQueries({ queryKey: ['solgo-positions', chain] }),
      queryClient.invalidateQueries({ queryKey: ['solgo-history'] }),
      queryClient.invalidateQueries({ queryKey: ['balance', chain] }),
    ])

  const initializeMutation = useMutation({
    mutationKey: ['solgo-initialize', chain],
    mutationFn: () => send(async (admin) => [await getInitializeInstructionAsync({ admin, feeBps: 200 })]),
    onSettled: invalidate,
  })

  const openPositionMutation = useMutation({
    mutationKey: ['solgo-open', chain],
    mutationFn: async (p: OpenParams) => {
      if (!account) throw new Error('Wallet not connected')
      const priceUpdate = priceAccountFor(0)
      const live = await fetchPushFeedPrice(client.rpc, priceUpdate)
      const { strike, lower, upper, multiplier } = p.build(live.price)
      const sig = await send(async (user) => [
        await getOpenPositionInstructionAsync({
          user,
          priceUpdate,
          assetIndex: 0,
          mode: p.mode,
          direction: p.direction,
          strike,
          lower,
          upper,
          multiplier,
          durationSecs: p.durationSecs,
          stake: p.stakeLamports,
          nonce: p.nonce,
        }),
      ])
      const [position] = await findPositionPda({ user: account.address, nonce: p.nonce })
      rememberNonce(position, p.nonce)
      return sig
    },
    onSettled: invalidate,
  })

  const settleMutation = useMutation({
    mutationKey: ['solgo-settle', chain],
    mutationFn: async (p: SettleParams) => {
      const nonce = await resolvePositionNonce(client.rpc, p.position, p.user)
      const priceUpdate = priceAccountFor(p.assetIndex)
      return send(async () => [
        await getSettlePositionInstructionAsync({ user: p.user, position: p.position, priceUpdate, nonce }),
      ])
    },
    onSettled: invalidate,
  })

  const refundMutation = useMutation({
    mutationKey: ['solgo-refund', chain],
    mutationFn: async (p: SettleParams) => {
      const nonce = await resolvePositionNonce(client.rpc, p.position, p.user)
      const priceUpdate = priceAccountFor(p.assetIndex)
      return send(async () => [
        await getRefundExpiredInstructionAsync({ user: p.user, position: p.position, priceUpdate, nonce }),
      ])
    },
    onSettled: invalidate,
  })

  return {
    programAddress: SOLGO_PROGRAM_ADDRESS,
    account,
    configQuery,
    priceAccountFor,
    initializeMutation,
    openPositionMutation,
    settleMutation,
    refundMutation,
  }
}
