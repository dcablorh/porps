/**
 * Checks the leaderboard data layer.
 *   npx -y tsx anchor/scripts/leaderboard.check.ts            (pure aggregation)
 *   RPC_URL=http://127.0.0.1:8899 npx -y tsx anchor/scripts/leaderboard.check.ts   (+ live scan of the program's txs)
 */
import { createSolanaRpc } from '@solana/kit'
import { aggregate, emptyLeaderCache, scanProgram, type LeaderCache } from '../../src/features/solgo/data-access/leaderboard-math'

const ok = (c: boolean, m: string) => {
  console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`)
  if (!c) process.exitCode = 1
}

const c: LeaderCache = {
  ...emptyLeaderCache(),
  opened: {
    p1: { user: 'A', stake: '10000000' },
    p2: { user: 'A', stake: '10000000' },
    p3: { user: 'B', stake: '20000000' },
    p4: { user: 'B', stake: '10000000' },
    old: { user: 'C', stake: '10000000' },
  },
  settled: {
    p1: { payout: '18620000', won: true, time: 1_800_000_000 },
    p2: { payout: '0', won: false, time: 1_800_000_000 },
    p3: { payout: '0', won: false, time: 1_800_000_000 },
    p4: { payout: '10000000', won: true, time: 1_800_000_000 }, // refund-sized payout = push
    old: { payout: '99000000', won: true, time: 1_000 }, // before the season
    ghost: { payout: '5', won: true, time: 1_800_000_000 }, // opening tx not scanned
  },
}
const { rows, unmatched } = aggregate(c, 1_700_000_000)
ok(rows[0].wallet === 'A' && rows[0].netLamports === -1_380_000n && rows[0].wins === 1 && rows[0].losses === 1, 'wallet A net −1.38M lamports (1 win, 1 loss)')
ok(rows[1].wallet === 'B' && rows[1].netLamports === -20_000_000n && rows[1].losses === 1 && rows[1].wins === 0, 'wallet B net −20M (push is neither win nor loss)')
ok(unmatched === 1, 'settle without a scanned open is counted as unmatched, not attributed')
ok(!rows.some((r) => r.wallet === 'C'), 'settles before the season start are excluded')

async function live() {
  const url = process.env.RPC_URL
  if (!url) return
  const rpc = createSolanaRpc(url)
  const t0 = Date.now()
  const first = await scanProgram(rpc as never, emptyLeaderCache())
  const agg = aggregate(first, 0)
  console.log(`live scan: ${Object.keys(first.opened).length} opens, ${Object.keys(first.settled).length} settles in ${Date.now() - t0}ms; unmatched ${agg.unmatched}`)
  for (const r of agg.rows) console.log(`  ${r.wallet}  net ${(Number(r.netLamports) / 1e6).toFixed(2)} PLAY  W${r.wins}/L${r.losses}  rounds ${r.rounds}`)
  ok(Object.keys(first.opened).length > 0 && Object.keys(first.settled).length > 0, 'scan found opens and settles on-chain')
  const second = await scanProgram(rpc as never, first)
  ok(JSON.stringify(second.settled) === JSON.stringify(first.settled), 'incremental re-scan from the cursor changes nothing')
}
live().catch((e) => {
  console.error(e)
  process.exit(1)
})
