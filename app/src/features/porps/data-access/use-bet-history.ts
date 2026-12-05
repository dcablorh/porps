import { useQuery } from '@tanstack/react-query'
import { usePlayerAddresses } from '../../session/use-player-wallet'
import { RELAYER_URL } from './relayer'
import type { BetHistoryEntry } from './bet-history-types'

export type { BetHistoryEntry } from './bet-history-types'

/**
 * Settled bets. Positions are closed on-chain when settled, so history comes
 * from the relayer's event index (GET /v1/history). Without a relayer this is empty.
 * Merged across the session key, the main wallet and past session keys.
 */
export function useBetHistory() {
  const owners = usePlayerAddresses()
  return useQuery({
    queryKey: ['solgo-history', owners.join(',')],
    enabled: owners.length > 0 && !!RELAYER_URL,
    refetchInterval: 5_000,
    queryFn: async (): Promise<BetHistoryEntry[]> => {
      const lists = await Promise.all(
        owners.map(async (user) => {
          const res = await fetch(`${RELAYER_URL}/v1/history?user=${user}&limit=100`)
          if (!res.ok) throw new Error(`history ${res.status}`)
          return ((await res.json()) as { entries: BetHistoryEntry[] }).entries
        }),
      )
      return lists
        .flat()
        .filter((e) => e.status === 'WON' || e.status === 'LOST' || e.status === 'REFUNDED')
        .sort((a, b) => sortKey(b) - sortKey(a))
    },
  })
}

const sortKey = (e: BetHistoryEntry) => e.settledAt ?? e.openedAt ?? 0
