/**
 * Burner wallet: a devnet keypair kept in this browser, funded by the pm-AMM faucet (mUSDC)
 * and the Porps gas drip (a little devnet SOL for fees). Devnet play money only.
 */
import { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js'
import { AnchorProvider, type Wallet } from '@anchor-lang/core'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
import { PmAmmClient } from '@pm-amm/sdk'
import bs58 from 'bs58'
import { BURNER_KEY, FAUCET_URL, MUSDC_MINT, PM_AMM_PROGRAM_ID } from './config'
import type { Transaction, VersionedTransaction } from '@solana/web3.js'

export function loadOrCreateBurner(): Keypair {
  const saved = localStorage.getItem(BURNER_KEY)
  if (saved) {
    try { return Keypair.fromSecretKey(bs58.decode(saved)) } catch { /* replace a corrupt entry */ }
  }
  const kp = Keypair.generate()
  localStorage.setItem(BURNER_KEY, bs58.encode(kp.secretKey))
  return kp
}
export const exportBurner = () => localStorage.getItem(BURNER_KEY)
export function resetBurner() { localStorage.removeItem(BURNER_KEY) }

export interface Balances { sol: number; usdc: number }
export async function getBalances(conn: Connection, owner: PublicKey): Promise<Balances> {
  const [lamports, usdc] = await Promise.all([
    conn.getBalance(owner),
    conn.getTokenAccountBalance(getAssociatedTokenAddressSync(MUSDC_MINT, owner)).then((r) => Number(r.value.uiAmount ?? 0)).catch((e) => {
      // A wallet with no mUSDC account yet is a real zero; any other failure must surface, not read as 0.
      if (/could not find account|invalid param|not found/i.test(String((e as Error)?.message || e))) return 0
      throw e
    }),
  ])
  return { sol: lamports / LAMPORTS_PER_SOL, usdc }
}

export interface FundResult {
  /** One-line status for the toast, or null if nothing happened. */
  note: string | null
  /** The shared pm-AMM faucet refused today (daily cap or per-wallet cooldown). */
  capped: boolean
  /** mUSDC actually received from either source in this call. */
  got: number
}

/** What the Porps backup drip will send, from the server (null if unreachable). */
export async function dripInfo(): Promise<{ usdc: number; available: boolean } | null> {
  try {
    const r = await fetch('/api/drip', { cache: 'no-store' })
    const j = await r.json()
    return r.ok && typeof j.usdc === 'number' ? { usdc: j.usdc, available: !!j.available } : null
  } catch { return null }
}

const FAUCET_SKIP_KEY = 'porps-faucet-capped-until'

/** Ask the faucets for whatever is low. SOL comes from the Porps gas drip only when `gas` is set (right before a
 *  trade), so visits that never trade never spend sponsor SOL. The shared pm-AMM faucet is tried first; when it is
 *  capped, the Porps backup drip sends its own fixed amount (read from the server, never hardcoded here). */
export async function ensureFunded(conn: Connection, owner: PublicKey, b: Balances, gas = false): Promise<FundResult> {
  const wallet = owner.toBase58()
  const notes: string[] = []
  let capped = false
  let got = 0
  if (b.usdc < 5) {
    const skipUntil = Number(sessionStorage.getItem(FAUCET_SKIP_KEY) || 0)
    let faucetMsg = ''
    if (Date.now() < skipUntil) { capped = true; faucetMsg = 'The shared mUSDC faucet is capped today' }
    else {
      const r = await fetch(FAUCET_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet, role: 'player' }) }).catch(() => null)
      const j = (await r?.json().catch(() => ({}))) as { signature?: string; error?: string } | undefined
      if (r?.ok && j?.signature) {
        await conn.confirmTransaction(j.signature, 'confirmed').catch(() => {})
        notes.push('Added mUSDC from the shared faucet')
        got += 1000
      } else if (r?.status === 429) {
        capped = true
        faucetMsg = (j?.error || 'The shared mUSDC faucet is capped today').replace(/\.?$/, '')
        sessionStorage.setItem(FAUCET_SKIP_KEY, String(Date.now() + 20 * 60_000))
      } else {
        faucetMsg = 'The shared mUSDC faucet did not answer'
      }
    }
    if (!got) {
      const d = await fetch('/api/drip', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet }) }).catch(() => null)
      const dj = (await d?.json().catch(() => ({}))) as { signature?: string; usdc?: number; already?: number; error?: string } | undefined
      if (d?.ok && dj?.signature) {
        await conn.confirmTransaction(dj.signature, 'confirmed').catch(() => {})
        const amt = Number(dj.usdc ?? 0)
        got += amt
        notes.push(`${faucetMsg ? faucetMsg + '. ' : ''}Porps sent you ${amt} mUSDC to play with.`)
      } else if (d?.ok && dj?.already != null) {
        notes.push(`You already have ${dj.already.toFixed(2)} mUSDC.`)
      } else {
        notes.push(`${faucetMsg ? faucetMsg + '. ' : ''}${dj?.error || 'The backup drip is unavailable right now. Try again soon.'}`)
      }
    }
  }
  if (gas && b.sol < 0.004) {
    const r = await fetch('/api/gas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet }) }).catch(() => null)
    const j = (await r?.json().catch(() => ({}))) as { signature?: string; sol?: number; error?: string } | undefined
    if (r?.ok && j?.signature) { await conn.confirmTransaction(j.signature, 'confirmed').catch(() => {}); notes.push(`+${j.sol} SOL for fees`) }
    else if (j?.error) notes.push(j.error)
  }
  return { note: notes.length ? notes.join(' · ') : null, capped, got }
}

class KeypairWallet implements Wallet {
  constructor(readonly payer: Keypair) {}
  get publicKey() { return this.payer.publicKey }
  async signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T> {
    if ('version' in tx) (tx as VersionedTransaction).sign([this.payer])
    else (tx as Transaction).partialSign(this.payer)
    return tx
  }
  async signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> {
    return Promise.all(txs.map((t) => this.signTransaction(t)))
  }
}

export function burnerClient(conn: Connection, kp: Keypair) {
  const provider = new AnchorProvider(conn, new KeypairWallet(kp), { commitment: 'confirmed' })
  return PmAmmClient.fromProvider(provider, PM_AMM_PROGRAM_ID, MUSDC_MINT)
}
export const readOnlyClient = (conn: Connection) => PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, MUSDC_MINT)
