import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { aggregate, emptyLeaderCache, scanProgram, type LeaderCache, type LeaderRow } from './leaderboard-math'
import { GHS_PER_PLAY, lamportsToPlay } from '../modes/units'

export { GHANA_SEASON_START } from './leaderboard-math'
export { GHS_PER_PLAY }

const CACHE_KEY = 'solgo.leaderboard.v1'
/** Optional hosted JSON snapshot: [{ wallet, netLamports: "123", wins, losses, rounds }], used if the RPC scan fails and nothing is cached. */
const FALLBACK_URL = process.env.EXPO_PUBLIC_LEADERBOARD_URL?.replace(/\/$/, '') || undefined

export interface LeaderEntry extends LeaderRow {
  rank: number
  netPlay: number
  /** Indicative only (PLAY has no cash value); null when GHS_PER_PLAY is unset. */
  netGhs: number | null
}
export interface Leaderboard {
  rows: LeaderEntry[]
  source: 'chain' | 'cache' | 'url' | 'empty'
  updatedAt: number
  /** Settled positions whose opening tx is outside the scanned window (not counted). */
  unmatched: number
}

function decorate(rows: LeaderRow[]): LeaderEntry[] {
  return rows.map((r, i) => {
    const netPlay = lamportsToPlay(r.netLamports)
    return { ...r, rank: i + 1, netPlay, netGhs: GHS_PER_PLAY === null ? null : netPlay * GHS_PER_PLAY }
  })
}

async function readCache(): Promise<LeaderCache | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY)
    const c = raw ? (JSON.parse(raw) as LeaderCache) : null
    return c && c.v === 1 ? c : null
  } catch {
    return null
  }
}

/** Ghana-season ranking by net P&L (PLAY), aggregated from PositionOpened/PositionSettled events. */
export function useLeaderboard() {
  const { client, chain } = useMobileWallet()
  return useQuery({
    queryKey: ['solgo-leaderboard', chain],
    enabled: !!client,
    refetchInterval: 30_000,
    queryFn: async (): Promise<Leaderboard> => {
      const cached = await readCache()
      try {
        const next = await scanProgram(client.rpc as never, cached ?? emptyLeaderCache())
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(next))
        const { rows, unmatched } = aggregate(next)
        return { rows: decorate(rows), source: 'chain', updatedAt: next.updatedAt, unmatched }
      } catch {
        if (cached) {
          const { rows, unmatched } = aggregate(cached)
          return { rows: decorate(rows), source: 'cache', updatedAt: cached.updatedAt, unmatched }
        }
        if (FALLBACK_URL) {
          try {
            const res = await fetch(FALLBACK_URL)
            const json = (await res.json()) as { wallet: string; netLamports: string; wins: number; losses: number; rounds: number }[]
            const rows = json.map((r) => ({ ...r, netLamports: BigInt(r.netLamports) })).sort((a, b) => (a.netLamports > b.netLamports ? -1 : 1))
            return { rows: decorate(rows), source: 'url', updatedAt: Date.now(), unmatched: 0 }
          } catch {
            // fall through
          }
        }
        return { rows: [], source: 'empty', updatedAt: 0, unmatched: 0 }
      }
    },
  })
}
