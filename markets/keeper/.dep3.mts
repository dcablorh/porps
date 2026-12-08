import { Connection, PublicKey } from '@solana/web3.js'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
const c = new Connection('https://api.devnet.solana.com', 'confirmed')
const drip = new PublicKey('4wKZRwK99NZg9dvVnnVss5S4h6YmyLc3jQDjVELF4B7A')
const ata = getAssociatedTokenAddressSync(new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'), drip)
const s = await c.getSignaturesForAddress(ata, { limit: 8 })
for (const x of s) {
  const tx = await c.getParsedTransaction(x.signature, { maxSupportedTransactionVersion: 0 }).catch(() => null)
  if (!tx) continue
  const f = (arr: any[]) => arr.filter((b) => b.owner === drip.toBase58()).reduce((s, b) => s + Number(b.uiTokenAmount.uiAmount), 0)
  console.log(new Date(x.blockTime! * 1000).toISOString().slice(5, 19), x.signature, 'drip USDC delta', (f(tx.meta!.postTokenBalances || []) - f(tx.meta!.preTokenBalances || [])).toFixed(2), (x.memo || '').slice(0, 50))
}
