import { Connection, PublicKey } from '@solana/web3.js'
const c = new Connection('https://api.devnet.solana.com', 'confirmed')
const want: Record<string, string> = { builder: 'AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre', drip: '4wKZRwK99NZg9dvVnnVss5S4h6YmyLc3jQDjVELF4B7A' }
for (const [n, a] of Object.entries(want)) {
  const s = await c.getSignaturesForAddress(new PublicKey(a), { limit: 40 })
  for (const x of s) {
    if ((x.blockTime || 0) < Date.parse('2026-12-07T23:00:00Z') / 1000) continue
    const tx = await c.getParsedTransaction(x.signature, { maxSupportedTransactionVersion: 0 })
    const keys = tx!.transaction.message.accountKeys.map((k) => k.pubkey.toBase58())
    const i = keys.indexOf(a)
    const d = (tx!.meta!.postBalances[i] - tx!.meta!.preBalances[i]) / 1e9
    const progs = [...new Set(tx!.transaction.message.instructions.map((ix: any) => ix.programId.toBase58().slice(0, 6)))]
    console.log(n, new Date(x.blockTime! * 1000).toISOString().slice(5, 19), x.signature, 'delta SOL', d.toFixed(4), 'programs', progs.join(','), (x.memo || '').replace(/^\[[0-9]+\] /, '').slice(0, 90))
  }
}
