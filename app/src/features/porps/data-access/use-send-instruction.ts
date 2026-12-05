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
import { assertWithinLossLimit } from './loss-limit'
import { fetchRelayerConfig, RELAYER_URL, RelayerRejected, submitSponsored } from './relayer'
import { getWalletBlockhash, walletRequest } from './wallet-request'
import { buildSigned, sendAndConfirmWire } from '../../session/session-core'
import { getActiveSessionSigner } from '../../session/session-store'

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
 * validates the tx (PORPS-only instructions, compute caps, per-wallet rate limit),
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
      // Session wallet: the ephemeral key signs locally, so there is no wallet prompt per trade.
      const session = getActiveSessionSigner()
      if (session) return sendWithSession(client.rpc, session, build)
      if (!account) throw new Error('Wallet not connected')
      if (RELAYER_URL) {
        let feePayer: Awaited<ReturnType<typeof fetchRelayerConfig>>['feePayer'] | null = null
        try {
          feePayer = (await fetchRelayerConfig()).feePayer
        } catch (e) {
          console.warn('[porps] relayer unavailable, sending directly', e)
        }
        if (feePayer) {
          // 'finalized' so Solflare's simulation recognises the blockhash as devnet (wallet-request.ts).
          const { value: blockhash } = await getWalletBlockhash(client.rpc)
          const user = createNoopSigner(account.address)
          const instructions = await build(user)
          assertWithinLossLimit(instructions)
          const message = pipe(
            createTransactionMessage({ version: 0 }),
            (m) => setTransactionMessageFeePayer(feePayer, m),
            (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
            (m) => appendTransactionMessageInstructions(instructions, m),
          )
          // A wallet failure (closed, declined, timed out) is final for this tap: falling through
          // to the direct path used to open the wallet a second time right after the user closed it.
          const signed = await walletRequest(() => signTransactions(compileTransaction(message)))
          await waitUntilAppActive()
          try {
            const sig = signature(await submitSponsored(getBase64EncodedWireTransaction(signed)))
            lastRoute = 'relayer'
            return sig // the relayer only answers after the tx is confirmed
          } catch (e) {
            if (e instanceof RelayerRejected) throw e
            console.warn('[porps] relayer failed after signing, sending directly', e)
          }
        }
      }
      const {
        context: { slot: minContextSlot },
        value: latestBlockhash,
      } = await getWalletBlockhash(client.rpc)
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
      const sig = signature(
        getBase58Decoder().decode(await walletRequest(() => signAndSendTransactionMessageWithSigners(message))),
      )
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

/**
 * Session path: same relayer sponsorship (relayer = fee payer, session key = the one other signer,
 * exactly what /v1/sponsor validates), but signed on-device with the session key. If the relayer
 * is unreachable the session key pays its own fee and sends directly.
 */
async function sendWithSession(
  rpc: ReturnType<typeof useMobileWallet>['client']['rpc'],
  session: NonNullable<ReturnType<typeof getActiveSessionSigner>>,
  build: Parameters<SendInstructions>[0],
): Promise<Signature> {
  const instructions = await build(session)
  assertWithinLossLimit(instructions)
  if (RELAYER_URL) {
    try {
      const { feePayer } = await fetchRelayerConfig()
      const { wire } = await buildSigned(rpc as never, feePayer, instructions, [session])
      const sig = signature(await submitSponsored(wire))
      lastRoute = 'relayer'
      return sig
    } catch (e) {
      if (e instanceof RelayerRejected) throw e
      console.warn('[porps] relayer unavailable, session key pays its own fee', e)
    }
  }
  const { wire } = await buildSigned(rpc as never, session.address, instructions, [session])
  const sig = await sendAndConfirmWire(rpc as never, wire)
  lastRoute = 'direct'
  return sig
}
