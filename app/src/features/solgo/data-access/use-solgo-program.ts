import { useMutation, useQuery } from '@tanstack/react-query'
import type { Address } from '@solana/kit'
import {
  fetchConfig,
  findConfigPda,
  findPositionPda,
  findTreasuryPda,
  getOpenPositionInstructionAsync,
  getSettlePositionInstructionAsync,
  getRefundExpiredInstructionAsync,
  getInitializeInstructionAsync,
  SOLGO_PROGRAM_ADDRESS,
} from '@project/anchor'
import { useMobileWallet } from '@wallet-ui/react-native-kit'

export const MODE_UPDOWN = 0
export const MODE_RANGE = 1

/**
 * Devnet price update account for SOL/USD, posted by the Pyth receiver pusher.
 * The relayer will own update-posting later; this unblocks the client MVP.
 */
export const DEVNET_SOL_USD_PRICE_UPDATE = new Address('8HFt5THLBdqs2SqFyBAtFeUpKftLPchdtsswdJSDvex4')

export function useSolgoProgram() {
  const { client, chain, sendTransactions, account } = useMobileWallet()

  const configQuery = useQuery({
    queryKey: ['solgo-config', chain],
    queryFn: async () => {
      const rpc = client.rpc
      const [configPda] = await findConfigPda()
      return fetchConfig(rpc, configPda)
    },
    enabled: !!client,
  })

  const initializeMutation = useMutation({
    mutationKey: ['solgo-initialize', chain],
    mutationFn: async () => {
      const ix = await getInitializeInstructionAsync({ feeBps: 200, admin: account!.address })
      return sendTransactions([ix])
    },
  })

  const openPositionMutation = useMutation({
    mutationKey: ['solgo-open', chain],
    mutationFn: async (params: {
      mode: number
      direction: number
      strike: number
      lower: number
      upper: number
      multiplier: number
      durationSecs: number
      stake: number
      nonce: number
    }) => {
      const user = account!.address
      const [configPda] = await findConfigPda()
      const [treasuryPda] = await findTreasuryPda()
      const [positionPda] = await findPositionPda({ user, nonce: params.nonce })
      const ix = await getOpenPositionInstructionAsync({
        assetIndex: 0,
        mode: params.mode,
        direction: params.direction,
        strike: params.strike,
        lower: params.lower,
        upper: params.upper,
        multiplier: params.multiplier,
        durationSecs: params.durationSecs,
        stake: params.stake,
        nonce: params.nonce,
        user,
        config: configPda,
        position: positionPda,
        treasury: treasuryPda,
        priceUpdate: DEVNET_SOL_USD_PRICE_UPDATE,
      })
      return sendTransactions([ix])
    },
  })

  const settleMutation = useMutation({
    mutationKey: ['solgo-settle', chain],
    mutationFn: async (params: { user: Address; nonce: number }) => {
      const [configPda] = await findConfigPda()
      const [treasuryPda] = await findTreasuryPda()
      const [positionPda] = await findPositionPda({ user: params.user, nonce: params.nonce })
      const ix = await getSettlePositionInstructionAsync({
        user: params.user,
        config: configPda,
        position: positionPda,
        treasury: treasuryPda,
        priceUpdate: DEVNET_SOL_USD_PRICE_UPDATE,
        nonce: params.nonce,
      })
      return sendTransactions([ix])
    },
  })

  const refundMutation = useMutation({
    mutationKey: ['solgo-refund', chain],
    mutationFn: async (params: { user: Address; nonce: number }) => {
      const [configPda] = await findConfigPda()
      const [treasuryPda] = await findTreasuryPda()
      const [positionPda] = await findPositionPda({ user: params.user, nonce: params.nonce })
      const ix = await getRefundExpiredInstructionAsync({
        user: params.user,
        config: configPda,
        position: positionPda,
        treasury: treasuryPda,
        priceUpdate: DEVNET_SOL_USD_PRICE_UPDATE,
        nonce: params.nonce,
      })
      return sendTransactions([ix])
    },
  })

  return {
    programAddress: SOLGO_PROGRAM_ADDRESS,
    account,
    configQuery,
    initializeMutation,
    openPositionMutation,
    settleMutation,
    refundMutation,
  }
}
