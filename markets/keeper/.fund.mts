import { Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js'
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction } from '@solana/spl-token'
import fs from 'node:fs'
const c = new Connection('https://api.devnet.solana.com', 'confirmed')
const builder = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('/home/box/porps-keys/builder.json', 'utf8'))))
const to = new PublicKey('25qTuvVEHfjJXRe5S47nRJ5BuzbEkv8psYZE5dNSqBek')
const U = new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')
const src = getAssociatedTokenAddressSync(U, builder.publicKey), dst = getAssociatedTokenAddressSync(U, to)
const tx = new Transaction().add(createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, dst, to, U), createTransferInstruction(src, dst, builder.publicKey, 30_000_000))
const sig = await c.sendTransaction(tx, [builder])
await c.confirmTransaction(sig, 'confirmed')
console.log('fund sig', sig, 'builder usdc', (await c.getTokenAccountBalance(src)).value.uiAmount, 'tester usdc', (await c.getTokenAccountBalance(dst)).value.uiAmount)
