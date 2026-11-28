import type { Address } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { usePlayerWallet as useMobileWallet } from '../../session/use-player-wallet'

// The player's balance in lamports: the session key while a session is active, else the wallet.
// Pass `address` to read a specific account (Settings shows the main wallet).
export function useBalanceQuery(address?: Address) {
  const { account: player, chain, client } = useMobileWallet()
  const account = address ? { address } : player

  return useQuery({
    enabled: !!account,
    queryKey: ['balance', chain, account?.address],
    queryFn: async () => {
      if (!account) {
        return null
      }
      const { value } = await client.rpc.getBalance(account.address).send()
      return value
    },
  })
}
