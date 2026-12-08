import { Connection, PublicKey } from '@solana/web3.js'
const c = new Connection('https://api.devnet.solana.com', 'confirmed')
const s = await c.getSignaturesForAddress(new PublicKey('25qTuvVEHfjJXRe5S47nRJ5BuzbEkv8psYZE5dNSqBek'), { limit: 10 })
for (const x of s) console.log(new Date((x.blockTime || 0) * 1000).toISOString(), x.signature, x.err ? 'ERR' : 'ok')
