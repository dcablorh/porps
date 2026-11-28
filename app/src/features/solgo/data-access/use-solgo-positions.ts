import { useQuery } from '@tanstack/react-query'
import { getBase58Decoder, getBase64Encoder, type Address, type Base58EncodedBytes } from '@solana/kit'
import { getPositionDecoder, POSITION_DISCRIMINATOR, SOLGO_PROGRAM_ADDRESS, type Position } from '@project/anchor'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { usePlayerAddresses } from '../../session/use-player-wallet'

export const POSITION_STATUS = ['OPEN', 'WON', 'LOST', 'REFUNDED', 'PENDING_REVEAL'] as const

export interface PositionWithAddress extends Position {
  address: Address
}

/**
 * Live (unsettled) positions for a user. Settled/refunded positions are closed
 * on-chain, so history must come from PositionSettled events (indexer/keeper).
 * Without `user`: every address that is "mine" (session key, main wallet, past session keys).
 */
export function useSolgoPositions(user?: Address) {
  const { chain, client } = useMobileWallet()
  const mine = usePlayerAddresses()
  const owners = user ? [user] : mine
  return useQuery({
    queryKey: ['solgo-positions', chain, owners.join(',')],
    enabled: owners.length > 0,
    refetchInterval: 5_000,
    queryFn: async (): Promise<PositionWithAddress[]> => {
      const all = await Promise.all(owners.map((owner) => fetchPositions(client.rpc, owner)))
      return all.flat().sort((x, y) => Number(y.openedAt - x.openedAt))
    },
  })
}

async function fetchPositions(rpc: ReturnType<typeof useMobileWallet>['client']['rpc'], owner: Address): Promise<PositionWithAddress[]> {
      const res = await rpc
        .getProgramAccounts(SOLGO_PROGRAM_ADDRESS, {
          encoding: 'base64',
          filters: [
            { memcmp: { offset: 0n, bytes: getBase58Decoder().decode(POSITION_DISCRIMINATOR) as Base58EncodedBytes, encoding: 'base58' } },
            { memcmp: { offset: 8n, bytes: owner as unknown as Base58EncodedBytes, encoding: 'base58' } },
          ],
        })
        .send()
      const decoder = getPositionDecoder()
      return (res as unknown as Array<{ pubkey: Address; account: { data: [string, string] } }>)
        .map(({ pubkey, account: a }) => ({ address: pubkey, ...decoder.decode(getBase64Encoder().encode(a.data[0])) }))
}
