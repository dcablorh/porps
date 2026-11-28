import { useQuery } from '@tanstack/react-query'
import { getBase58Decoder, getBase64Encoder, type Address, type Base58EncodedBytes } from '@solana/kit'
import { getPositionDecoder, POSITION_DISCRIMINATOR, SOLGO_PROGRAM_ADDRESS, type Position } from '@project/anchor'
import { useMobileWallet } from '@wallet-ui/react-native-kit'

export const STATUS_OPEN = 0
export const STATUS_WON = 1
export const STATUS_LOST = 2
export const STATUS_REFUNDED = 3

export interface PositionItem {
  address: Address
  data: Position
}

/** All of the connected wallet's Position accounts, newest first. Polls so keeper settlements show up. */
export function usePositions({ refetchIntervalMs = 5_000 }: { refetchIntervalMs?: number } = {}) {
  const { account, chain, client } = useMobileWallet()
  return useQuery({
    enabled: !!account,
    queryKey: ['solgo-positions', chain, account?.address],
    refetchInterval: refetchIntervalMs,
    queryFn: async (): Promise<PositionItem[]> => {
      if (!account) return []
      const res = await client.rpc
        .getProgramAccounts(SOLGO_PROGRAM_ADDRESS, {
          encoding: 'base64',
          filters: [
            {
              memcmp: {
                offset: 0n,
                bytes: getBase58Decoder().decode(POSITION_DISCRIMINATOR) as Base58EncodedBytes,
                encoding: 'base58',
              },
            },
            { memcmp: { offset: 8n, bytes: account.address as unknown as Base58EncodedBytes, encoding: 'base58' } },
          ],
        })
        .send()
      const decoder = getPositionDecoder()
      const items: PositionItem[] = []
      for (const a of res) {
        try {
          items.push({ address: a.pubkey, data: decoder.decode(new Uint8Array(getBase64Encoder().encode(a.account.data[0]))) })
        } catch {
          // older layout, skip
        }
      }
      return items.sort((x, y) => Number(y.data.openedAt - x.data.openedAt))
    },
  })
}
