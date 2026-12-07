/**
 * Burner wallet: a devnet keypair kept in this browser. A new wallet gets the Porps signup grant ONCE
 * (real Circle devnet USDC, tracked on chain by the server so it can never be claimed twice), plus a little
 * devnet SOL for fees when it first trades. After that, top up from Circle's faucet (USDC) or the Solana faucet.
 */
import { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js'
import { AnchorProvider, type Wallet } from '@anchor-lang/core'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
import { PmAmmClient } from '@pm-amm/sdk'
import bs58 from 'bs58'
import { BURNER_KEY, PM_AMM_PROGRAM_ID } from './config'
import { USDC_MINT } from './collateral'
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
    conn.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, owner)).then((r) => Number(r.value.uiAmount ?? 0)).catch((e) => {
      // A wallet with no USDC account yet is a real zero; any other failure must surface, not read as 0.
      if (/could not find account|invalid param|not found/i.test(String((e as Error)?.message || e))) return 0
      throw e
    }),
  ])
  return { sol: lamports / LAMPORTS_PER_SOL, usdc }
}

export interface GrantInfo { usdc: number; available: boolean; stock?: number }
export interface FundResult {
  note: string | null
  /** This wallet already had its one-time grant (or the server refused it for good). */
  used: boolean
  got: number
}

/** The one-time signup grant: amount and whether the grant wallet can pay it right now. */
export async function grantInfo(): Promise<GrantInfo | null> {
  try {
    const r = await fetch('/api/grant', { cache: 'no-store' })
    const j = await r.json()
    return r.ok && typeof j.usdc === 'number' ? j : null
  } catch { return null }
}

const GRANT_SEEN = 'porps-grant-v1'
export const grantUsedHere = (w: string) => { try { return localStorage.getItem(GRANT_SEEN) === w } catch { return false } }

/** Ask for the one-time signup grant (USDC). SOL for fees comes from the Porps gas drip only when `gas` is set
 *  (right before a trade), so visits that never trade never spend sponsor SOL. */
export async function ensureFunded(conn: Connection, owner: PublicKey, b: Balances, gas = false, grant = true): Promise<FundResult> {
  const wallet = owner.toBase58()
  const notes: string[] = []
  let used = false
  let got = 0
  if (grant && b.usdc < 1) {
    const d = await fetch('/api/grant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet }) }).catch(() => null)
    const dj = (await d?.json().catch(() => ({}))) as { signature?: string; usdc?: number; used?: boolean; error?: string } | undefined
    if (d?.ok && dj?.signature) {
      await conn.confirmTransaction(dj.signature, 'confirmed').catch(() => {})
      got = Number(dj.usdc ?? 0)
      notes.push(`Welcome! Porps sent your one-time ${got} USDC to trade with.`)
      try { localStorage.setItem(GRANT_SEEN, wallet) } catch { /* private mode */ }
    } else if (dj?.used) {
      used = true
      try { localStorage.setItem(GRANT_SEEN, wallet) } catch { /* private mode */ }
      notes.push(dj.error || 'This wallet already received its one-time grant. Get more from the Circle USDC faucet.')
    } else {
      notes.push(dj?.error || 'The signup grant is unavailable right now. Try again soon.')
    }
  }
  if (gas && b.sol < 0.004) {
    const r = await fetch('/api/gas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet }) }).catch(() => null)
    const j = (await r?.json().catch(() => ({}))) as { signature?: string; sol?: number; error?: string } | undefined
    if (r?.ok && j?.signature) { await conn.confirmTransaction(j.signature, 'confirmed').catch(() => {}); notes.push(`+${j.sol} SOL for fees`) }
    else if (j?.error) notes.push(j.error)
  }
  return { note: notes.length ? notes.join(' · ') : null, used, got }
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

// pm-AMM's send.* helpers read each market's own collateral mint, so one client serves USDC and SOL markets.
export function burnerClient(conn: Connection, kp: Keypair) {
  const provider = new AnchorProvider(conn, new KeypairWallet(kp), { commitment: 'confirmed' })
  return PmAmmClient.fromProvider(provider, PM_AMM_PROGRAM_ID, USDC_MINT)
}
export const readOnlyClient = (conn: Connection) => PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, USDC_MINT)
