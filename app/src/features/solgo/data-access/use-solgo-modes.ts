import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Address, Signature } from '@solana/kit'
import {
  findPositionPda,
  getOpenLuckyInstructionAsync,
  getOpenMoonshotInstructionAsync,
  getRevealLuckyInstruction,
} from '@project/anchor'
import { usePlayerWallet as useMobileWallet } from '../../session/use-player-wallet'
import { createLuckySecret, luckyCommitment, type MoonshotLeverage } from './modes'
import { SOL_USD_PUSH_FEED } from './pyth-push-feed'
import { useSendInstructions } from './use-send-instruction'

export interface OpenMoonshotParams {
  direction: 0 | 1 // 0 = long, 1 = short
  leverage: MoonshotLeverage // 2 | 5 | 10 | 25
  durationSecs: number // 1..3600
  stakeLamports: bigint
  nonce?: bigint // default Date.now()
  assetIndex?: number // default 0 (SOL/USD)
}

export interface OpenLuckyParams {
  direction: 0 | 1 // 0 = UP, 1 = DOWN
  durationSecs: number // 60..3600
  stakeLamports: bigint
  nonce?: bigint
  assetIndex?: number
}

/** Keep this until reveal; losing `secret` forfeits the stake after 30s. */
export interface LuckyTicket {
  signature: Signature
  user: Address
  nonce: bigint
  position: Address
  secret: Uint8Array
}

export interface RevealLuckyParams {
  user: Address
  nonce: bigint
  secret: Uint8Array
}

/** Mutations for the Moonshot and Lucky position kinds (settle/refund live in useSolgoProgram). */
export function useSolgoModes() {
  const { account, chain } = useMobileWallet()
  const send = useSendInstructions()
  const queryClient = useQueryClient()
  const onSettled = () => queryClient.invalidateQueries({ queryKey: ['solgo-positions', chain] })

  const openMoonshotMutation = useMutation({
    mutationKey: ['solgo-open-moonshot', chain],
    mutationFn: async (p: OpenMoonshotParams): Promise<{ signature: Signature; nonce: bigint; position: Address }> => {
      if (!account) throw new Error('Wallet not connected')
      const nonce = p.nonce ?? BigInt(Date.now())
      const [position] = await findPositionPda({ user: account.address, nonce })
      const signature = await send(async (user) => [
        await getOpenMoonshotInstructionAsync({
          user,
          position,
          priceUpdate: SOL_USD_PUSH_FEED,
          assetIndex: p.assetIndex ?? 0,
          direction: p.direction,
          leverage: p.leverage,
          durationSecs: BigInt(p.durationSecs),
          stake: p.stakeLamports,
          nonce,
        }),
      ])
      return { signature, nonce, position }
    },
    onSettled,
  })

  const openLuckyMutation = useMutation({
    mutationKey: ['solgo-open-lucky', chain],
    mutationFn: async (p: OpenLuckyParams): Promise<LuckyTicket> => {
      if (!account) throw new Error('Wallet not connected')
      const nonce = p.nonce ?? BigInt(Date.now())
      const secret = createLuckySecret()
      const commitment = await luckyCommitment(secret, account.address, nonce)
      const [position] = await findPositionPda({ user: account.address, nonce })
      const signature = await send(async (user) => [
        await getOpenLuckyInstructionAsync({
          user,
          position,
          priceUpdate: SOL_USD_PUSH_FEED,
          assetIndex: p.assetIndex ?? 0,
          direction: p.direction,
          commitment,
          durationSecs: BigInt(p.durationSecs),
          stake: p.stakeLamports,
          nonce,
        }),
      ])
      return { signature, user: account.address, nonce, position, secret }
    },
    onSettled,
  })

  /** Reveal must land >= 1 slot after open and within 30s; any signer may reveal (e.g. a relayer). */
  const revealLuckyMutation = useMutation({
    mutationKey: ['solgo-reveal-lucky', chain],
    mutationFn: async (p: RevealLuckyParams): Promise<Signature> => {
      const [position] = await findPositionPda({ user: p.user, nonce: p.nonce })
      return send((revealer) => [getRevealLuckyInstruction({ revealer, position, nonce: p.nonce, secret: p.secret })])
    },
    onSettled,
  })

  return { openMoonshotMutation, openLuckyMutation, revealLuckyMutation }
}
