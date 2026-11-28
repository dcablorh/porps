import { useQuery } from '@tanstack/react-query'
import type { Address, Signature } from '@solana/kit'
import {
  fetchMaybeConfig,
  fetchMaybePosition,
  findConfigPda,
  findPositionPda,
  getSettlePositionInstructionAsync,
} from '@project/anchor'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchPushFeedPrice, SOL_USD_PUSH_FEED } from '../data-access/pyth-push-feed'
import { findPositionEvents } from '../data-access/solgo-events'
import { useSendInstructions } from '../data-access/use-send-instruction'

/** The price the program settles against: the on-chain Pyth push feed (not Hermes). */
export function useOnChainPrice(intervalMs = 2_000) {
  const { client, chain } = useMobileWallet()
  return useQuery({
    queryKey: ['solgo-onchain-price', chain],
    enabled: !!client,
    refetchInterval: intervalMs,
    queryFn: () => fetchPushFeedPrice(client.rpc),
  })
}

export function useFeeBps() {
  const { client, chain } = useMobileWallet()
  const q = useQuery({
    queryKey: ['solgo-config-fee', chain],
    enabled: !!client,
    staleTime: 60_000,
    queryFn: async () => {
      const [pda] = await findConfigPda()
      const c = await fetchMaybeConfig(client.rpc, pda)
      return c.exists ? { feeBps: Number(c.data.feeBps), minStake: c.data.minStake, maxStake: c.data.maxStake, paused: c.data.paused } : null
    },
  })
  return q
}

/** Poll a position account. `data` is null once it is closed (settled/refunded/forfeit). */
export function useWatchPosition(user?: Address, nonce?: bigint, intervalMs = 1_500) {
  const { client, chain } = useMobileWallet()
  return useQuery({
    queryKey: ['solgo-watch-position', chain, user, nonce?.toString()],
    enabled: !!client && !!user && nonce !== undefined,
    refetchInterval: intervalMs,
    queryFn: async () => {
      const [pda] = await findPositionPda({ user: user!, nonce: nonce! })
      const acc = await fetchMaybePosition(client.rpc, pda)
      return { address: pda, position: acc.exists ? acc.data : null }
    },
  })
}

/** Result of a closed position, wherever the settle came from (player, relayer, keeper). */
export function usePositionOutcome(position?: Address, enabled = true) {
  const { client, chain } = useMobileWallet()
  return useQuery({
    queryKey: ['solgo-outcome', chain, position],
    enabled: !!client && !!position && enabled,
    refetchInterval: (q) => (q.state.data?.settled || q.state.data?.refunded ? false : 2_500),
    queryFn: () => findPositionEvents(client.rpc as never, position!),
  })
}

/** Permissionless settle from the app (the keeper normally does it; this is the manual path). */
export function useSettleNow() {
  const send = useSendInstructions()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ user, nonce }: { user: Address; nonce: bigint }): Promise<Signature> => {
      const [position] = await findPositionPda({ user, nonce })
      return send(async () => [await getSettlePositionInstructionAsync({ user, position, priceUpdate: SOL_USD_PUSH_FEED, nonce })])
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['solgo-watch-position'] }),
  })
}

/** True when the failure just means somebody else (keeper) already closed the position. */
export function alreadySettled(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e)
  return /AccountNotInitialized|already settled|3012|not initialized/i.test(m)
}
