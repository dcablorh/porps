/** Node-only helpers for the box keeper and scripts: keypair file and a JSON ledger on disk. */
import fs from 'fs'
import path from 'path'
import { Keypair } from '@solana/web3.js'
import type { Ledger, LedgerStore } from './keeper'

export const BUILDER_KEYPAIR = process.env.BUILDER_KEYPAIR || '/home/box/porps-keys/builder.json'
export const STATE_DIR = process.env.STATE_DIR || path.join(__dirname, '..', 'state')

export function loadKeypair(file = BUILDER_KEYPAIR): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, 'utf8'))))
}

export function fileStore(dir = STATE_DIR): LedgerStore {
  const file = path.join(dir, 'ledger.json')
  fs.mkdirSync(dir, { recursive: true })
  return {
    load: () => (fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Ledger) : null),
    save: (l) => fs.writeFileSync(file, JSON.stringify(l, null, 2)),
  }
}
