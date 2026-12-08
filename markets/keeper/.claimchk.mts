import { Connection, PublicKey } from '@solana/web3.js'
const c = new Connection('https://api.devnet.solana.com', 'confirmed')
for (const s of ['3c3T92trZtpu5UkfhtEiDJMPkXrW7RLvFz3ysw7KMDjwkuRHr9P34nmEXPZbpLWwesig76iDLrJ5dvwYs9HKugZ8']) {
  const tx = await c.getParsedTransaction(s, { maxSupportedTransactionVersion: 0 })
  const m = tx!.meta!
  const pre = new Map(m.preTokenBalances!.map((b) => [b.accountIndex, b]))
  for (const b of m.postTokenBalances!) {
    if (!b.owner?.startsWith('25qT')) continue
    const p = pre.get(b.accountIndex)
    console.log('tester token', b.mint, 'pre', p?.uiTokenAmount.uiAmount, 'post', b.uiTokenAmount.uiAmount)
  }
  console.log('logs:', m.logMessages!.filter((l) => /Instruction:/.test(l)).join(' | '))
}
