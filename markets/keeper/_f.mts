import { Connection, PublicKey } from '@solana/web3.js'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
const c = new Connection('https://api.devnet.solana.com','confirmed')
const B=new PublicKey('AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre')
const U=new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')
const ata=getAssociatedTokenAddressSync(U,B)
const sigs=await c.getSignaturesForAddress(ata,{limit:60})
let n=0
for (const s of sigs) {
  const t:any = await c.getParsedTransaction(s.signature,{maxSupportedTransactionVersion:0}).catch((e:any)=>{return null})
  if(!t||t.meta?.err) continue
  const logs:string[]=t.meta.logMessages||[]
  if(!logs.some(l=>/Instruction: Swap/.test(l))) continue
  const pre=t.meta.preTokenBalances||[], post=t.meta.postTokenBalances||[]
  const rows:string[]=[]
  for(const p of post){ const q=pre.find((x:any)=>x.accountIndex===p.accountIndex); const d=Number(p.uiTokenAmount.uiAmount||0)-Number(q?.uiTokenAmount.uiAmount||0); if(Math.abs(d)>1e-9) rows.push(`${(p.owner||'').slice(0,6)}/${p.mint.slice(0,4)} ${d>0?'+':''}${d.toFixed(6)}`) }
  console.log(new Date((s.blockTime||0)*1000).toISOString().slice(11,19), s.signature, '\n   ', rows.join(' | '))
  if(++n>=3) break
}
