#!/usr/bin/env node
// LOCAL TESTING ONLY. Writes a solana-test-validator --account JSON for a Pyth
// PriceUpdateV2 account (owner = Pyth receiver), cloned from a template and
// rewritten with the given feed id, price and publish time.
//   node forge-price-account.mjs <template.json> <out.json> <pubkey> <feedIdHex> <price> <expo> <publishTime>
import { readFileSync, writeFileSync } from 'node:fs'
const [tpl, out, pubkey, feedHex, price, expo, publishTime] = process.argv.slice(2)
if (!publishTime) {
  console.error('usage: forge-price-account.mjs <template.json> <out.json> <pubkey> <feedIdHex> <price> <expo> <publishTime>')
  process.exit(1)
}
const j = JSON.parse(readFileSync(tpl, 'utf8'))
const b = Buffer.from(j.account.data[0], 'base64')
let o = 8 + 32
if (b[o] !== 1) throw new Error('template must be a Full-verification PriceUpdateV2')
o += 1
Buffer.from(feedHex.replace(/^0x/, ''), 'hex').copy(b, o)
o += 32
b.writeBigInt64LE(BigInt(price), o)
b.writeBigUInt64LE(BigInt(price) / 2000n, o + 8) // conf = 0.05%
b.writeInt32LE(Number(expo), o + 16)
b.writeBigInt64LE(BigInt(publishTime), o + 20)
b.writeBigInt64LE(BigInt(publishTime) - 1n, o + 28)
j.pubkey = pubkey
j.account.rentEpoch = 0 // u64::MAX does not survive JSON.parse
j.account.data[0] = b.toString('base64')
writeFileSync(out, JSON.stringify(j))
console.log(`${out}: ${pubkey} feed ${feedHex.slice(0, 8)}… price ${price}e${expo} publish ${publishTime}`)
