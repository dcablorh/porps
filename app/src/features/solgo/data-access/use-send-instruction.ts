import {
  appendTransactionMessageInstructions,
  assertIsTransactionMessageWithSingleSendingSigner,
  createTransactionMessage,
  getBase58Decoder,
  pipe,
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

export type SendInstructions = (
  build: (signer: TransactionSigner) => Promise<Instruction[]> | Instruction[],
) => Promise<Signature>

/**
 * Signs and sends instructions with the connected wallet over Mobile Wallet
 * Adapter (wallet = only signer and fee payer) and waits for confirmation.
 * A relayer/sponsored path can provide the same signature.
 */
export function useSendInstructions(): SendInstructions {
  const { account, client, getTransactionSigner } = useMobileWallet()
  return useCallback<SendInstructions>(
    async (build) => {
      if (!account) throw new Error('Wallet not connected')
      const {
        context: { slot: minContextSlot },
        value: latestBlockhash,
      } = await client.rpc.getLatestBlockhash().send()
      const signer = getTransactionSigner(account.address, minContextSlot)
      const instructions = await build(signer)
      const message = pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayerSigner(signer, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
        (m) => appendTransactionMessageInstructions(instructions, m),
      )
      assertIsTransactionMessageWithSingleSendingSigner(message)
      const sig = signature(getBase58Decoder().decode(await signAndSendTransactionMessageWithSigners(message)))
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
    },
    [account, client, getTransactionSigner],
  )
}
