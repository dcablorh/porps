/**
 * Headless checks for wallet adapters, deep links, and the live Phoenix book.
 * Does not open a real wallet or submit a transaction.
 */
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare'
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom'
import { WalletAdapterNetwork } from '@solana/wallet-adapter-base'

const APP = 'https://porps-markets.vercel.app/#/markets'
const fails = []
const ok = (name, cond, detail = '') => {
  if (cond) console.log('ok ', name, detail)
  else { console.error('FAIL', name, detail); fails.push(name) }
}

const browseDeepLink = (kind, page) => {
  const u = encodeURIComponent(page)
  const ref = encodeURIComponent('https://porps-markets.vercel.app')
  return kind === 'solflare'
    ? `https://solflare.com/ul/v1/browse/${u}?ref=${ref}`
    : `https://phantom.app/ul/browse/${u}?ref=${ref}`
}

const solflare = browseDeepLink('solflare', APP)
const phantom = browseDeepLink('phantom', APP)
ok('solflare deep link host', solflare.startsWith('https://solflare.com/ul/v1/browse/'))
ok('solflare encodes page', solflare.includes(encodeURIComponent(APP)))
ok('phantom deep link host', phantom.startsWith('https://phantom.app/ul/browse/'))
ok('phantom encodes page', phantom.includes(encodeURIComponent(APP)))

if (typeof globalThis.window === 'undefined') globalThis.window = globalThis
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map()
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
}

const s = new SolflareWalletAdapter({ network: WalletAdapterNetwork.Devnet })
const p = new PhantomWalletAdapter()
ok('Solflare adapter name', /solflare/i.test(s.name), s.name)
ok('Phantom adapter name', /phantom/i.test(p.name), p.name)
ok('Solflare readyState is a string', typeof s.readyState === 'string', s.readyState)
ok('Phantom readyState is a string', typeof p.readyState === 'string', p.readyState)
ok('neither adapter is connected in this environment', s.connected === false && p.connected === false)

const rank = (n) => (/^solflare$/i.test(n) ? 0 : /^phantom$/i.test(n) ? 1 : 10)
const ranked = ['Backpack', 'Phantom', 'Solflare', 'Glow'].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
ok('sort puts Solflare first', ranked[0] === 'Solflare', ranked.join(' > '))

const r = await fetch('https://perp-api.phoenix.trade/v1/view/orderbook/SOL', { headers: { accept: 'application/json' } })
ok('phoenix SOL book http', r.ok, String(r.status))
const j = await r.json()
ok('phoenix SOL mid is a number', Number.isFinite(j.mid), String(j.mid))
ok('phoenix SOL has bid and ask', Array.isArray(j.bids) && Array.isArray(j.asks) && j.bids[0] && j.asks[0])
console.log('phoenix SOL mid', j.mid, 'bid', j.bids[0][0], 'ask', j.asks[0][0], 'slot', j.slot)

if (fails.length) { console.error('failed:', fails.join(', ')); process.exit(1) }
console.log('all headless checks passed')
