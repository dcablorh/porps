/**
 * Scripted stand-in for Byte: plays one full SOLGO run over the HTTP API exactly as the spec declares it.
 *   BASE=http://localhost:8795 npx tsx scripts/byte-agent-e2e.ts [--cash-out-after N]
 * Strategy: follow the gap between the live market (referencePrice) and the oracle, else 1-minute momentum.
 */
const BASE = (process.env.BASE ?? 'http://localhost:8795').replace(/\/$/, '')
const cashAfter = process.argv.includes('--cash-out-after') ? Number(process.argv[process.argv.indexOf('--cash-out-after') + 1]) : 0
const ts = () => new Date().toISOString().slice(11, 19)
type S = Record<string, any>

async function call(method: string, path: string, body?: unknown, key?: string): Promise<S> {
  const t0 = Date.now()
  const r = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const j = (await r.json()) as S
  const ms = Date.now() - t0
  if (ms > 12_000) console.log(`${ts()} !! ${method} ${path} took ${ms}ms (> Byte's 12s timeout)`)
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j)}`)
  return { ...j, _ms: ms }
}

async function main() {
  const start = await call('POST', '/byte/v1/start', { callsign: 'e2e-agent' })
  const key = start.apiKey as string
  console.log(`${ts()} START run ${start.runId} (${start._ms}ms) bankroll ${start.bankroll.currentPlay} PLAY`)
  console.log(`         funding tx ${start.chain.fundingTx}`)
  console.log(`         run wallet ${start.chain.runWallet}`)
  console.log(`         watch ${start.watchUrl}`)
  let s = start
  let steps = 0
  let seenResults = 0
  let calls = 0
  while (s.status !== 'finished' && steps++ < 200) {
    if (s.canCall) {
      if (cashAfter && calls >= cashAfter) {
        s = await call('POST', '/byte/v1/cash-out', {}, key)
        console.log(`${ts()} CASH_OUT accepted=${s.accepted} (${s._ms}ms) -> ${s.lastEvent}`)
        continue
      }
      const m = s.market
      const gap = m.referenceMinusOracle ?? 0
      const dir = Math.abs(gap) > 0.01 ? (gap > 0 ? 'up' : 'down') : (m.change1mPct ?? 0) >= 0 ? 'up' : 'down'
      const stake = s.record.streak >= 2 ? '50' : s.record.streak <= -2 ? '10' : '20'
      const seconds = calls % 3 === 2 ? '60' : '30'
      s = await call('POST', '/byte/v1/call', { direction: dir, stake, seconds }, key)
      calls += s.accepted ? 1 : 0
      console.log(`${ts()} CALL_${dir.toUpperCase()} stake=${stake} ${seconds}s accepted=${s.accepted} (${s._ms}ms) ${s.error ?? ''}`)
      if (s.openCall) console.log(`         strike $${s.openCall.strikePrice} position ${s.openCall.positionAccount}`)
    } else {
      s = await call('POST', '/byte/v1/wait', {}, key)
      if (s.phase !== 'call_live' || steps % 3 === 0) console.log(`${ts()} WAIT (${s._ms}ms) ${s.phase}: ${s.lastEvent}`)
    }
    for (const r of s.results.slice(seenResults)) {
      console.log(`${ts()} SETTLED R${r.round} ${r.direction} ${r.stakePlay} PLAY strike $${r.strikePrice} settle $${r.settlePrice ?? '?'} => ${r.result} ${r.profitPlay >= 0 ? '+' : ''}${r.profitPlay}`)
      console.log(`         open   ${r.openTx}\n         settle ${r.settleTx}`)
    }
    seenResults = s.results.length
  }
  const fin = await call('GET', '/byte/v1/state', undefined, key)
  const pub = await call('GET', `/byte/v1/runs/${start.runId}`)
  console.log(`${ts()} FINISHED status=${fin.status} reason=${fin.finishReason} outcome=${fin.outcome} score=${fin.score} PLAY (${fin.record.wins}W-${fin.record.losses}L)`)
  console.log(`         public spectator JSON agrees: status=${pub.status} score=${pub.score}`)
  console.log(`         ${fin.lastEvent}`)
  console.log(`         run wallet (swept back to house) ${fin.chain.runWallet}`)
  const again = await call('POST', '/byte/v1/call', { direction: 'up', stake: '10', seconds: '30' }, key)
  console.log(`         call after finish -> accepted=${again.accepted} error="${again.error}" (sticky end)`)
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
