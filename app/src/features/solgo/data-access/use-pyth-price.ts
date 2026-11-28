import { useQuery } from '@tanstack/react-query'
import { createSolanaRpc, devnet } from '@solana/kit'
import { fetchPushFeedPrice } from './pyth-push-feed'

/**
 * Live SOL/USD from the on-chain Pyth push feed, the same account the program settles against.
 *
 * Why not Hermes: since 2026-08-26 hermes.pyth.network answers 401 without a paid API key, and an API key
 * cannot ship in an app bundle. The push-feed account is permissionless, needs no key and works in the
 * browser (CORS-friendly devnet RPC) as well as on Android. No wallet required.
 */
export const SOL_USD_FEED_ID = '0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d'

const rpc = createSolanaRpc(devnet(process.env.EXPO_PUBLIC_DEVNET_RPC ?? 'https://api.devnet.solana.com'))

interface LivePrice {
  price: number // already scaled to a float
  confidence: number
  publish_time: number
}

async function fetchPrice(): Promise<LivePrice> {
  const p = await fetchPushFeedPrice(rpc as never)
  const scale = 10 ** p.exponent
  return { price: Number(p.price) * scale, confidence: Number(p.conf) * scale, publish_time: Number(p.publishTime) }
}

export function usePythPrice({ refetchIntervalMs = 2000 }: { feedId?: string; refetchIntervalMs?: number } = {}) {
  return useQuery({
    queryKey: ['pyth-push-price'],
    queryFn: fetchPrice,
    refetchInterval: refetchIntervalMs,
    retry: 2,
  })
}
