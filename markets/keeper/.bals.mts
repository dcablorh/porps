import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
const c = new Connection('https://api.devnet.solana.com','confirmed')
const U=new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')
const W=new PublicKey('So11111111111111111111111111111111111111112')
for (const [n,a] of [['builder','AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre'],['drip','4wKZRwK99NZg9dvVnnVss5S4h6YmyLc3jQDjVELF4B7A'],['sponsor','7eEYMWmesxi2XAoNLUcTgkN1sesS1Yw76Gi9GBDBDXKP']]) {
  const pk=new PublicKey(a as string)
  const sol=(await c.getBalance(pk))/LAMPORTS_PER_SOL
  const tb=async(m:PublicKey)=>{try{return (await c.getTokenAccountBalance(getAssociatedTokenAddressSync(m,pk))).value.uiAmount}catch{return 0}}
  console.log(n, 'sol', sol.toFixed(4), 'usdc', await tb(U), 'wsol', await tb(W))
}
for (const [n,a] of [['tester','25qTuvVEHfjJXRe5S47nRJ5BuzbEkv8psYZE5dNSqBek']]) {
  const pk=new PublicKey(a as string)
  const sol=(await c.getBalance(pk))/LAMPORTS_PER_SOL
  const tb=async(m:PublicKey)=>{try{return (await c.getTokenAccountBalance(getAssociatedTokenAddressSync(m,pk))).value.uiAmount}catch{return 0}}
  console.log(n, 'sol', sol.toFixed(4), 'usdc', await tb(U), 'wsol', await tb(W))
}
