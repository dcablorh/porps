import {
  appendTransactionMessageInstructions,
  assertIsTransactionMessageWithSingleSendingSigner,
  createTransactionMessage,
  getBase58Decoder,

  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signAndSendTransactionMessageWithSigners,
  type Address,
  type Base58EncodedBytes,
  type Signature,
} from '@solana/kit'
import { POSITION_DISCRIMINATOR, SOLGO_PROGRAM_ADDRESS } from '@project/anchor'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import { getWalletBlockhash, walletRequest, connectWithTimeout } from '../solgo/data-access/wallet-request'
import {
  buildSigned,
  newSessionSeed,
  sendAndConfirmWire,
  sessionFundingLamports,
  sweepableLamports,
  transferSolInstruction,
} from './session-core'
import {
  createSession,
  forgetSession,
  getSessionSignerAnyState,
  getSessionState,
  loadSession,
  setSessionStatus,
  useSession,
} from './session-store'

type Rpc = ReturnType<typeof useMobileWallet>['client']['rpc']

export async function countOpenPositions(rpc: Rpc, owner: Address): Promise<number> {
  const res = await rpc
    .getProgramAccounts(SOLGO_PROGRAM_ADDRESS, {
      encoding: 'base64',
      dataSlice: { offset: 0, length: 0 },
      filters: [
        { memcmp: { offset: 0n, bytes: getBase58Decoder().decode(POSITION_DISCRIMINATOR) as Base58EncodedBytes, encoding: 'base58' } },
        { memcmp: { offset: 8n, bytes: owner as unknown as Base58EncodedBytes, encoding: 'base58' } },
      ],
    })
    .send()
  return (res as unknown as unknown[]).length
}

async function waitConfirmed(rpc: Rpc, sig: Signature, timeoutMs = 60_000) {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    const { value } = await rpc.getSignatureStatuses([sig]).send()
    const st = value[0]
    if (st?.err) throw new Error(`funding transaction failed: ${JSON.stringify(st.err)}`)
    if (st && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized')) return
    await new Promise((r) => setTimeout(r, 800))
  }
  throw new Error('timed out confirming the funding transaction')
}

function waitUntilAppActive() {
  if (AppState.currentState === 'active') return Promise.resolve()
  return new Promise<void>((resolve) => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        sub.remove()
        resolve()
      }
    })
  })
}

/** Sweep everything but the fee back to the owner, signed by the session key (no wallet prompt). */
export async function sweepSession(rpc: Rpc): Promise<{ signature: Signature | null; swept: bigint }> {
  const signer = getSessionSignerAnyState()
  const record = getSessionState().record
  if (!signer || !record) return { signature: null, swept: 0n }
  const { value: balance } = await rpc.getBalance(signer.address, { commitment: 'confirmed' }).send()
  const amount = sweepableLamports(balance)
  if (amount <= 0n) return { signature: null, swept: 0n }
  // Fee payer = the session key itself: the relayer only sponsors SOLGO instructions, and this
  // keeps the sweep working even if the relayer is down. Costs one 5,000-lamport base fee.
  const { wire } = await buildSigned(rpc as never, signer.address, [transferSolInstruction(signer.address, record.owner, amount)], [signer])
  const signature = await sendAndConfirmWire(rpc as never, wire)
  return { signature, swept: amount }
}

export function useSessionActions() {
  const mw = useMobileWallet()
  const session = useSession()
  const queryClient = useQueryClient()
  const rpc = mw.client.rpc

  /** One wallet prompt: transfer budget + buffer from the MWA wallet to a fresh session key. */
  const start = useCallback(
    async (budgetLamports: bigint): Promise<Signature> => {
      let owner = mw.account?.address
      if (!owner) owner = (await walletRequest(() => connectWithTimeout(() => mw.connect()))).address
      const seed = newSessionSeed()
      const signer = await createSession(seed, owner, budgetLamports)
      let sent: Signature | null = null
      try {
        // 'finalized' so Solflare's simulation recognises the blockhash as devnet (see wallet-request.ts).
        const {
          context: { slot: minContextSlot },
          value: latestBlockhash,
        } = await getWalletBlockhash(rpc)
        const walletSigner = mw.getTransactionSigner(owner, minContextSlot)
        const message = pipe(
          createTransactionMessage({ version: 0 }),
          (m) => setTransactionMessageFeePayerSigner(walletSigner, m),
          (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
          (m) => appendTransactionMessageInstructions([transferSolInstruction(owner!, signer.address, sessionFundingLamports(budgetLamports))], m),
        )
        assertIsTransactionMessageWithSingleSendingSigner(message)
        const sig = getBase58Decoder().decode(await walletRequest(() => signAndSendTransactionMessageWithSigners(message))) as Signature
        sent = sig
        await waitUntilAppActive()
        await waitConfirmed(rpc, sig)
        queryClient.invalidateQueries()
        return sig
      } catch (e) {
        // Wallet declined / never sent: the key holds nothing, drop it. If the transfer WAS sent
        // (confirmation just timed out) keep the key: it may still land, and End sweeps it back.
        if (!sent) {
          const { value } = await rpc.getBalance(signer.address).send().catch(() => ({ value: 1n }))
          if (value === 0n) await forgetSession()
        }
        throw e
      }
    },
    [mw, rpc, queryClient],
  )

  const resume = useCallback(() => setSessionStatus('active'), [])

  /**
   * End: stop using the key for bets, sweep what is free now. Returns how many rounds are still
   * open; their payouts and rent land in the session key later and the auto-sweeper collects them.
   */
  const end = useCallback(async (): Promise<{ signature: Signature | null; openRounds: number }> => {
    const record = getSessionState().record
    if (!record) return { signature: null, openRounds: 0 }
    await setSessionStatus('ending')
    const openRounds = await countOpenPositions(rpc, record.address)
    const { signature } = await sweepSession(rpc)
    if (openRounds === 0) {
      const { value } = await rpc.getBalance(record.address, { commitment: 'confirmed' }).send()
      if (sweepableLamports(value) === 0n) await forgetSession()
    }
    queryClient.invalidateQueries()
    return { signature, openRounds }
  }, [rpc, queryClient])

  const openRounds = useCallback(async () => {
    const record = getSessionState().record
    return record ? countOpenPositions(rpc, record.address) : 0
  }, [rpc])

  return { session, start, resume, end, openRounds }
}

/** Mount once: loads the stored session and, while it is ending, sweeps late payouts. */
export function useSessionLifecycle() {
  const mw = useMobileWallet()
  const session = useSession()
  const busy = useRef(false)
  useEffect(() => {
    void loadSession()
  }, [])
  useEffect(() => {
    if (session.status !== 'ending') return
    const rpc = mw.client.rpc
    const tick = async () => {
      if (busy.current) return
      busy.current = true
      try {
        const record = getSessionState().record
        if (!record) return
        const open = await countOpenPositions(rpc, record.address)
        await sweepSession(rpc)
        if (open === 0) {
          const { value } = await rpc.getBalance(record.address, { commitment: 'confirmed' }).send()
          if (sweepableLamports(value) === 0n) await forgetSession()
        }
      } catch (e) {
        console.warn('[session] auto-sweep', e)
      } finally {
        busy.current = false
      }
    }
    void tick()
    const id = setInterval(tick, 15_000)
    return () => clearInterval(id)
  }, [session.status, mw.client.rpc])
}

