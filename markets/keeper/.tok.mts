import { Connection, PublicKey } from '@solana/web3.js'
const c = new Connection('https://api.devnet.solana.com', 'confirmed')
for (const [n, a] of [['drip', '4wKZRwK99NZg9dvVnnVss5S4h6YmyLc3jQDjVELF4B7A'], ['builder', 'AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre']]) {
  const r = await c.getParsedTokenAccountsByOwner(new PublicKey(a), { programId: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA') })
  for (const x of r.value) { const i = x.account.data.parsed.info; console.log(n, i.mint, i.tokenAmount.uiAmount) }
}
