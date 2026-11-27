import { useQuery } from '@tanstack/react-query'

/**
 * Live price from Pyth Hermes (REST, no wallet needed).
 * SOL/USD feed id — same feed the on-chain program settles against.
 */
export const SOL_USD_FEED_ID = '0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d'

interface HermesPrice {
  price: number // already scaled to a float
  confidence: number
  publish_time: number
}

async function fetchPrice(feedId: string): Promise<HermesPrice> {
  const res = await fetch(`https://hermes.pyth.network/v2/updates/price/latest?ids[]=${feedId}`)
  if (!res.ok) throw new Error(`Hermes ${res.status}`)
  const json = await res.json()
  const p = json.parsed?.[0]?.price
  if (!p) throw new Error('no price')
  return { price: Number(p.price) * 10 ** p.expo, confidence: Number(p.conf) * 10 ** p.expo, publish_time: p.publish_time }
}

export function usePythPrice({ feedId = SOL_USD_FEED_ID, refetchIntervalMs = 2000 }: { feedId?: string; refetchIntervalMs?: number } = {}) {
  return useQuery({
    queryKey: ['pyth-price', feedId],
    queryFn: () => fetchPrice(feedId),
    refetchInterval: refetchIntervalMs,
  })
}
