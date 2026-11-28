import {
  appendTransactionMessageInstructions,
  assertIsTransactionMessageWithSingleSendingSigner,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signAndSendTransactionMessageWithSigners,
  signature,
  type Instruction,
  type Signature,
  type TransactionSigner,
} from '@solana/kit'
import {
  createRecentSignatureConfirmationPromiseFactory,
  getTimeoutPromise,
  waitForRecentTransactionConfirmationUntilTimeout,
} from '@solana/transaction-confirmation'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useCallback } from 'react'
import { AppState } from 'react-native'
import { assertWithinLossLimit, LossLimitReached } from './loss-limit'
import { fetchRelayerConfig, RELAYER_URL, RelayerRejected, submitSponsored } from './relayer'

export type SendInstructions = (
  build: (signer: TransactionSigner) => Promise<Instruction[]> | Instruction[],
) => Promise<Signature>

/** How the last transaction went out (for UI copy such as "gas sponsored"). */
export type SendRoute = 'relayer' | 'direct'
let lastRoute: SendRoute = 'direct'
export const getLastSendRoute = () => lastRoute

function waitUntilAppActive() {
  // Android blocks network access while the wallet is in front, so wait until this app is back.
  if (AppState.currentState === 'active') return Promise.resolve()
  return new Promise<void>((resolve) => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        sub.remove()
        resolve()
      }
    })
  })
}

/**
 * Signs and sends instructions and waits for confirmation.
 *
 * Sponsored (EXPO_PUBLIC_RELAYER_URL set): the relayer is the fee payer. The
 * wallet signs FIRST over MWA (signTransactions, no broadcast), then the relayer
 * validates the tx (SOLGO-only instructions, compute caps, per-wallet rate limit),
 * co-signs as fee payer, simulates and submits. The player still pays the stake
 * and position rent; only the network fee is sponsored. If the relayer is down or
 * rate-limits, we fall back to the direct path; if it rejects the tx itself
 * (policy/simulation), the error is surfaced.
 *
 * Direct: wallet = only signer and fee payer (MWA signAndSend).
 */
export function useSendInstructions(): SendInstructions {
  const { account, client, getTransactionSigner, signTransactions } = useMobileWallet()
  return useCallback<SendInstructions>(
    async (build) => {
      if (!account) throw new Error('Wallet not connected')
      if (RELAYER_URL) {
        try {
          const { feePayer } = await fetchRelayerConfig()
          const { value: blockhash } = await client.rpc.getLatestBlockhash().send()
          const user = createNoopSigner(account.address)
          const instructions = await build(user)
          assertWithinLossLimit(instructions)
          const message = pipe(
            createTransactionMessage({ version: 0 }),
            (m) => setTransactionMessageFeePayer(feePayer, m),
            (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
            (m) => appendTransactionMessageInstructions(instructions, m),
          )
          const signed = await signTransactions(compileTransaction(message))
          await waitUntilAppActive()
          const sig = signature(await submitSponsored(getBase64EncodedWireTransaction(signed)))
          lastRoute = 'relayer'
          return sig // the relayer only answers after the tx is confirmed
        } catch (e) {
          if (e instanceof RelayerRejected || e instanceof LossLimitReached) throw e
          if (e instanceof Error && /cancel|declin|reject/i.test(e.message)) throw e // user said no in the wallet
          console.warn('[solgo] relayer unavailable, sending directly', e)
        }
      }
      const {
        context: { slot: minContextSlot },
        value: latestBlockhash,
      } = await client.rpc.getLatestBlockhash().send()
      const signer = getTransactionSigner(account.address, minContextSlot)
      const instructions = await build(signer)
      assertWithinLossLimit(instructions)
      const message = pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayerSigner(signer, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
        (m) => appendTransactionMessageInstructions(instructions, m),
      )
      assertIsTransactionMessageWithSingleSendingSigner(message)
      const sig = signature(getBase58Decoder().decode(await signAndSendTransactionMessageWithSigners(message)))
      await waitUntilAppActive()
      lastRoute = 'direct'
      await waitForRecentTransactionConfirmationUntilTimeout({
        commitment: 'confirmed',
        getRecentSignatureConfirmationPromise: createRecentSignatureConfirmationPromiseFactory(client),
        getTimeoutPromise,
        signature: sig,
      })
      return sig
    },
    [account, client, getTransactionSigner, signTransactions],
  )
}
