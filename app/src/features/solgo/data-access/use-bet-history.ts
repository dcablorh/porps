import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { RELAYER_URL } from './relayer'
import type { BetHistoryEntry } from './bet-history-types'

export type { BetHistoryEntry } from './bet-history-types'

/**
 * Settled bets. Positions are closed on-chain when settled, so history comes
 * from the relayer's event index (GET /v1/history). Without a relayer this is empty.
 */
export function useBetHistory() {
  const { account } = useMobileWallet()
  return useQuery({
    queryKey: ['solgo-history', account?.address],
    enabled: !!account && !!RELAYER_URL,
    refetchInterval: 5_000,
    queryFn: async (): Promise<BetHistoryEntry[]> => {
      const res = await fetch(`${RELAYER_URL}/v1/history?user=${account!.address}&limit=100`)
      if (!res.ok) throw new Error(`history ${res.status}`)
      const json = (await res.json()) as { entries: BetHistoryEntry[] }
      return json.entries.filter((e) => e.status === 'WON' || e.status === 'LOST' || e.status === 'REFUNDED')
    },
  })
}
