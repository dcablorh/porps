/**
 * Headless checks for the Hermes missed-window path. Does not need a PYTH_API_KEY
 * and does not send any transaction.
 */
import { Keypair, PublicKey } from '@solana/web3.js'
import {
  fetchHermesUpdate, postUpdateIx, writeEncodedVaaIx, initEncodedVaaIx,
  verifyEncodedVaaV1Ix, closeEncodedVaaIx, reclaimRentIx, guardianSetPda,
  resolveWithHermes,
} from '../client/hermes'
import { Connection } from '@solana/web3.js'

const fails: string[] = []
const ok = (name: string, cond: unknown, detail = '') => {
  if (cond) console.log('ok ', name, detail)
  else { console.error('FAIL', name, detail); fails.push(name) }
}

const payer = Keypair.generate()
const vaa = Keypair.generate()
const price = Keypair.generate()
const msg = Buffer.from('hello-price-message')
const proof = [Array.from({ length: 20 }, (_, i) => i), Array.from({ length: 20 }, (_, i) => 20 - i)]

const post = postUpdateIx({
  payer: payer.publicKey,
  encodedVaa: vaa.publicKey,
  priceUpdate: price.publicKey,
  writeAuthority: payer.publicKey,
  merklePriceUpdate: { message: msg, proof },
  treasuryId: 7,
})
ok('post_update program is the Pyth receiver', post.programId.toBase58() === 'rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ')
ok('post_update has 7 accounts', post.keys.length === 7)
ok('post_update data starts with 8-byte discriminator', post.data.length >= 8)
// 8 disc + 4+msg + 4 + 20*2 + 1 treasury
ok('post_update data length', post.data.length === 8 + 4 + msg.length + 4 + 40 + 1, String(post.data.length))

const w = writeEncodedVaaIx(payer.publicKey, vaa.publicKey, 0, Buffer.from('abc'))
ok('write_encoded_vaa to wormhole', w.programId.toBase58() === 'HDwcJBJXjL9FpJ7UBsYBtaDjsBUhuLCUYoz3zr8SWWaQ')
ok('init/verify/close/reclaim construct', !!(
  initEncodedVaaIx(payer.publicKey, vaa.publicKey) &&
  verifyEncodedVaaV1Ix(payer.publicKey, vaa.publicKey, guardianSetPda(0)) &&
  closeEncodedVaaIx(payer.publicKey, vaa.publicKey) &&
  reclaimRentIx(payer.publicKey, price.publicKey)
))

async function main() {
  delete process.env.PYTH_API_KEY
  process.env.PYTH_HERMES_URL = 'https://hermes.pyth.network'
  const conn = new Connection('https://api.devnet.solana.com', 'confirmed')
  try {
    await resolveWithHermes(conn, payer, vaa.publicKey, Math.floor(Date.now() / 1000) - 120, 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d')
    ok('resolveWithHermes refuses without key', false)
  } catch (e) {
    ok('resolveWithHermes refuses without key', /PYTH_API_KEY is not set/.test((e as Error).message), (e as Error).message)
  }

  try {
    await fetchHermesUpdate(
      'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
      Math.floor(Date.now() / 1000) - 60,
      'https://hermes.pyth.network',
      '',
      8_000,
    )
    ok('Hermes REST without a key is unauthorized', false)
  } catch (e) {
    const m = (e as Error).message
    ok('Hermes REST without a key is rejected', /401|400|unauthorized|Unauthorized|invalid authorization/i.test(m), m.slice(0, 160))
  }

  ok('loaded hermes path without pyth-solana-receiver', true)

  if (fails.length) { console.error('failed:', fails.join(', ')); process.exit(1) }
  console.log('all hermes dry-run checks passed')
}
main().catch((e) => { console.error(e); process.exit(1) })
