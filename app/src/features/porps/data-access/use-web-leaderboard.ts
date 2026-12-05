import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery } from '@tanstack/react-query'
import { createSolanaRpc, devnet } from '@solana/kit'
import { aggregate, emptyLeaderCache, GHANA_SEASON_START, scanProgram, type LeaderCache } from './leaderboard-math'
import { RELAYER_URL } from './relayer'

export interface WebLeaderRow {
  wallet: string
  netLamports: bigint
  wins: number
  rounds: number
}

const CACHE_KEY = 'solgo.leaderboard.web.v1'
const rpc = createSolanaRpc(devnet(process.env.EXPO_PUBLIC_DEVNET_RPC ?? 'https://api.devnet.solana.com'))

/**
 * Read-only Ghana-season ranks for desktop web, no wallet. Prefers the relayer's event index
 * (GET /v1/leaderboard, one cheap request); falls back to scanning PositionOpened/Settled events on devnet.
 */
export function useWebLeaderboard() {
  return useQuery({
    queryKey: ['porps-web-leaderboard'],
    refetchInterval: 60_000,
    retry: 1,
    queryFn: async (): Promise<{ rows: WebLeaderRow[]; live: boolean }> => {
      if (RELAYER_URL) {
        try {
          const res = await fetch(`${RELAYER_URL}/v1/leaderboard?since=${GHANA_SEASON_START}`)
          if (res.ok) {
            const json = (await res.json()) as {
              rows: { wallet: string; netLamports: string; wins: number; rounds: number }[]
            }
            return { rows: json.rows.map((r) => ({ ...r, netLamports: BigInt(r.netLamports) })), live: true }
          }
        } catch {
          // relayer down: fall through to the on-chain scan
        }
      }
      let cached: LeaderCache | null = null
      try {
        const raw = await AsyncStorage.getItem(CACHE_KEY)
        cached = raw ? (JSON.parse(raw) as LeaderCache) : null
        if (cached?.v !== 1) cached = null
      } catch {}
      try {
        const next = await scanProgram(rpc as never, cached ?? emptyLeaderCache())
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(next)).catch(() => undefined)
        return { rows: aggregate(next).rows, live: true }
      } catch (e) {
        if (cached) return { rows: aggregate(cached).rows, live: false }
        throw e
      }
    },
  })
}
