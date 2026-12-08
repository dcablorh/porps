import { Connection, PublicKey } from '@solana/web3.js'
const c = new Connection('https://api.devnet.solana.com', 'confirmed')
const names: Record<string, string> = { AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre: 'builder', '4wKZRwK99NZg9dvVnnVss5S4h6YmyLc3jQDjVELF4B7A': 'drip' }
for (const [n, a] of Object.entries(names).map(([k, v]) => [v, k])) {
  const s = await c.getSignaturesForAddress(new PublicKey(a), { limit: 60 })
  const recent = s.filter((x) => (x.blockTime || 0) >= Date.parse('2026-12-07T23:00:00Z') / 1000 && !/porps","v":1,"t":"(open|resolve)/.test(x.memo || ''))
  for (const x of recent) {
    const tx = await c.getParsedTransaction(x.signature, { maxSupportedTransactionVersion: 0 }).catch(() => null)
    if (!tx) continue
    const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58())
    const i = keys.indexOf(a)
    const d = (tx.meta!.postBalances[i] - tx.meta!.preBalances[i]) / 1e9
    const tok = (arr: any[]) => arr.filter((b) => b.owner === a && b.mint === '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU').reduce((s, b) => s + Number(b.uiTokenAmount.uiAmount), 0)
    const du = tok(tx.meta!.postTokenBalances || []) - tok(tx.meta!.preTokenBalances || [])
    if (Math.abs(d) > 0.01 || Math.abs(du) > 0.01) console.log(n, new Date(x.blockTime! * 1000).toISOString().slice(5, 19), x.signature, 'SOL', d.toFixed(4), 'USDC', du.toFixed(2))
  }
}
