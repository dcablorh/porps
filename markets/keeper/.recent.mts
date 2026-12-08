import { Connection, PublicKey } from '@solana/web3.js'
const c = new Connection('https://api.devnet.solana.com', 'confirmed')
for (const [n, a] of [['builder', 'AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre'], ['drip', '4wKZRwK99NZg9dvVnnVss5S4h6YmyLc3jQDjVELF4B7A']]) {
  const s = await c.getSignaturesForAddress(new PublicKey(a), { limit: 25 })
  console.log('==', n)
  for (const x of s) console.log(new Date((x.blockTime || 0) * 1000).toISOString().slice(5, 19), x.signature.slice(0, 12), x.err ? 'ERR' : 'ok', (x.memo || '').slice(0, 60))
}
