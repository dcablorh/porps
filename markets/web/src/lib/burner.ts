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
    conn.getTokenAccountBalance(getAssociatedTokenAddressSync(MUSDC_MINT, owner)).then((r) => Number(r.value.uiAmount ?? 0)).catch(() => 0),
  ])
  return { sol: lamports / LAMPORTS_PER_SOL, usdc }
}

/** Ask the faucets for whatever is low. Returns a short status line for the UI.
 *  SOL comes from the Porps gas drip only when `gas` is set (right before a trade), so visits that never
 *  trade never spend sponsor SOL. */
export async function ensureFunded(conn: Connection, owner: PublicKey, b: Balances, gas = false): Promise<string | null> {
  const wallet = owner.toBase58()
  const notes: string[] = []
  if (b.usdc < 5) {
    const r = await fetch(FAUCET_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet, role: 'player' }) })
    const j = await r.json().catch(() => ({})) as { signature?: string; error?: string }
    if (r.ok && j.signature) {
      await conn.confirmTransaction(j.signature, 'confirmed').catch(() => {})
      notes.push('+1,000 mUSDC from the shared faucet')
    } else {
      const cap = r.status === 429
        ? (j.error || 'The shared mUSDC faucet is at its daily cap right now.')
        : (j.error || 'The shared mUSDC faucet did not send funds.')
      const d = await fetch('/api/drip', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet }) })
      const dj = await d.json().catch(() => ({})) as { signature?: string; usdc?: number; error?: string }
      if (d.ok && dj.signature) {
        await conn.confirmTransaction(dj.signature, 'confirmed').catch(() => {})
        const amt = Number(dj.usdc ?? 100)
        notes.push(`${cap.replace(/\.?$/, '')}. Porps sent you ${amt} mUSDC to play with.`)
      } else {
        notes.push(dj.error ? `${cap.replace(/\.?$/, '')}. ${dj.error}` : cap)
      }
    }
  }
  if (gas && b.sol < 0.004) {
    const r = await fetch('/api/gas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet }) })
    const j = await r.json().catch(() => ({}))
    if (r.ok && j.signature) { await conn.confirmTransaction(j.signature, 'confirmed').catch(() => {}); notes.push(`+${j.sol} SOL for fees`) }
    else if (j.error) notes.push(j.error)
  }
  return notes.length ? notes.join(' · ') : null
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
