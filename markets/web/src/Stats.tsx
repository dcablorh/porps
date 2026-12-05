import type { Connection } from '@solana/web3.js'
import type { PorpsMarket } from './lib/markets'

/** Traction dashboard (filled in next): users, trades, volume and fees on Porps markets, from chain. */
export function Stats({ markets }: { conn: Connection; markets: PorpsMarket[] }) {
  return (
    <main>
      <h2>Traction</h2>
      <p className="muted">{markets.length} Porps markets created so far. Full on-chain stats are coming.</p>
    </main>
  )
}
