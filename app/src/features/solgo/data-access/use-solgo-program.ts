import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  appendTransactionMessageInstruction,
  assertIsTransactionMessageWithSingleSendingSigner,
  createTransactionMessage,
  getBase58Decoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signAndSendTransactionMessageWithSigners,
  signature,
  type Address,
  type Instruction,
  type TransactionSigner,
} from '@solana/kit'
import {
  createRecentSignatureConfirmationPromiseFactory,
  getTimeoutPromise,
  waitForRecentTransactionConfirmationUntilTimeout,
} from '@solana/transaction-confirmation'
import { AppState } from 'react-native'
import {
  fetchMaybeConfig,
  findConfigPda,
  findPositionPda,
  getInitializeInstructionAsync,
  getOpenPositionInstructionAsync,
  getRefundExpiredInstructionAsync,
  getSettlePositionInstructionAsync,
  SOLGO_PROGRAM_ADDRESS,
} from '@project/anchor'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { fetchPushFeedPrice, SOL_USD_PUSH_FEED } from './pyth-push-feed'

export const MODE_UPDOWN = 0
export const MODE_RANGE = 1

export interface OpenParams {
  mode: number
  direction: 0 | 1
  /** Build strike / bounds / multiplier from the on-chain Pyth price (raw feed units). */
  build: (onChainPrice: bigint) => { strike: bigint; lower: bigint; upper: bigint; multiplier: number }
  durationSecs: number
  stakeLamports: bigint
  nonce: bigint
}

// Sends instructions through the wallet with Mobile Wallet Adapter. The wallet's
// sending signer is the only signer and fee payer.
export function useSolgoProgram() {
  const { account, chain, client, getTransactionSigner } = useMobileWallet()
  const queryClient = useQueryClient()

  async function sendInstruction(createInstruction: (signer: TransactionSigner) => Promise<Instruction>) {
    if (!account) throw new Error('Wallet not connected')
    const {
      context: { slot: minContextSlot },
      value: latestBlockhash,
    } = await client.rpc.getLatestBlockhash().send()
    const signer = getTransactionSigner(account.address, minContextSlot)
    const instruction = await createInstruction(signer)
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(signer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
      (m) => appendTransactionMessageInstruction(instruction, m),
    )
    assertIsTransactionMessageWithSingleSendingSigner(message)
    const signatureBytes = await signAndSendTransactionMessageWithSigners(message)
    const sig = signature(getBase58Decoder().decode(signatureBytes))
    // Android blocks network access while the wallet is in front, so wait until this app is back.
    if (AppState.currentState !== 'active') {
      await new Promise<void>((resolve) => {
        const sub = AppState.addEventListener('change', (state) => {
          if (state === 'active') {
            sub.remove()
            resolve()
          }
        })
      })
    }
    await waitForRecentTransactionConfirmationUntilTimeout({
      commitment: 'confirmed',
      getRecentSignatureConfirmationPromise: createRecentSignatureConfirmationPromiseFactory(client),
      getTimeoutPromise,
      signature: sig,
    })
    return sig
  }

  const configQuery = useQuery({
    queryKey: ['solgo-config', chain],
    queryFn: async () => {
      const [configPda] = await findConfigPda()
      return fetchMaybeConfig(client.rpc, configPda)
    },
    enabled: !!client,
  })

  const onSettled = () => queryClient.invalidateQueries({ queryKey: ['solgo-config', chain] })

  const initializeMutation = useMutation({
    mutationKey: ['solgo-initialize', chain],
    mutationFn: () => sendInstruction((admin) => getInitializeInstructionAsync({ admin, feeBps: 200 })),
    onSettled,
  })

  const openPositionMutation = useMutation({
    mutationKey: ['solgo-open', chain],
    mutationFn: async (p: OpenParams) => {
      const live = await fetchPushFeedPrice(client.rpc)
      const { strike, lower, upper, multiplier } = p.build(live.price)
      return sendInstruction((user) =>
        getOpenPositionInstructionAsync({
          user,
          priceUpdate: SOL_USD_PUSH_FEED,
          assetIndex: 0,
          mode: p.mode,
          direction: p.direction,
          strike,
          lower,
          upper,
          multiplier,
          durationSecs: p.durationSecs,
          stake: p.stakeLamports,
          nonce: p.nonce,
        }),
      )
    },
    onSettled,
  })

  const settleMutation = useMutation({
    mutationKey: ['solgo-settle', chain],
    mutationFn: (p: { user: Address; nonce: bigint }) =>
      sendInstruction(async () => {
        const [position] = await findPositionPda({ user: p.user, nonce: p.nonce })
        return getSettlePositionInstructionAsync({ user: p.user, position, priceUpdate: SOL_USD_PUSH_FEED, nonce: p.nonce })
      }),
  })

  const refundMutation = useMutation({
    mutationKey: ['solgo-refund', chain],
    mutationFn: (p: { user: Address; nonce: bigint }) =>
      sendInstruction(async () => {
        const [position] = await findPositionPda({ user: p.user, nonce: p.nonce })
        return getRefundExpiredInstructionAsync({ user: p.user, position, priceUpdate: SOL_USD_PUSH_FEED, nonce: p.nonce })
      }),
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
