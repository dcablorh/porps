import { PublicKey } from '@solana/web3.js'

/** Same list as markets/keeper/src/config.ts. Coinbase products are only for the reference chart; Pyth settles. */
export interface AssetInfo { symbol: string; name: string; feedId: string; account: PublicKey; dp: number; coinbase: string; tint: string; glyph: string }
export const ASSETS: AssetInfo[] = [
  { symbol: 'SOL', name: 'Solana', feedId: 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d', account: new PublicKey('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE'), dp: 4, coinbase: 'SOL-USD', tint: '#c084fc', glyph: 'S' },
  { symbol: 'BTC', name: 'Bitcoin', feedId: 'e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43', account: new PublicKey('4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo'), dp: 2, coinbase: 'BTC-USD', tint: '#ffd23a', glyph: 'B' },
  { symbol: 'ETH', name: 'Ethereum', feedId: 'ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace', account: new PublicKey('42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC'), dp: 2, coinbase: 'ETH-USD', tint: '#8ea0ff', glyph: 'E' },
]
export const assetOf = (symbol: string) => ASSETS.find((a) => a.symbol === symbol)
