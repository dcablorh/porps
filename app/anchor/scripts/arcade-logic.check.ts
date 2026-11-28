import { applyRun, emptyArcade, makeTickRounds, makeCandles, scoreTick, scoreRecall, candleId, RECALL_CANDLES } from '../../src/features/solgo/modes/arcade/arcade-logic'
const assert = (c: boolean, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1) } else console.log('PASS', m) }
const r = makeTickRounds(7)
assert(r.length === 10 && r[0].width > r[9].width && r.every((x) => x.center - x.width / 2 > 0 && x.center + x.width / 2 < 1), 'tick rounds shrink and stay on the chart')
const centre = scoreTick(r[0].center, r[0], 0)
assert(centre.hit && centre.points === 200 && centre.combo === 1, 'dead-centre hit = 200 pts')
assert(!scoreTick(r[0].center + 0.5, r[0], 3).hit, 'far tap misses and resets combo')
assert(scoreTick(r[0].center, r[0], 4).points === 400, 'combo 4 doubles the next hit')
let combo = 0, total = 0
for (const x of r) { const s = scoreTick(x.center, x, combo); combo = s.combo; total += s.points }
assert(total > 2500, `perfect run scores ${total} (> top ladder tier 2500)`)
const truth = makeCandles(3)
assert(truth.length === RECALL_CANDLES, 'five candles')
const perfect = scoreRecall(truth.map(candleId), truth)
assert(perfect.correct === 5 && perfect.points === 550, 'perfect recall = 550')
assert(scoreRecall([null, null, null, null, null], truth).points === 0, 'empty recall = 0')
let st = emptyArcade('2026-11-28')
let a = applyRun(st, 'tick', 1600, '2026-11-28'); st = a.state
assert(a.pointsAwarded === 170 && a.runsLeft === 2, 'first run 1600 → 50+120 pts, 2 runs left')
a = applyRun(st, 'tick', 1600, '2026-11-28'); st = a.state
assert(a.pointsAwarded === 0, 'same tiers are not paid twice in a day')
a = applyRun(st, 'tick', 2600, '2026-11-28'); st = a.state
assert(a.pointsAwarded === 300 && a.newBadges.length === 1, '2600 pays top tier + badge')
a = applyRun(st, 'candle', 1650, '2026-11-28'); st = a.state
assert(a.scored === false && a.pointsAwarded === 0 && st.best.candle === 1650, 'run 4 is practice: no pts, best still saved')
a = applyRun(st, 'candle', 700, '2026-11-29')
assert(a.scored && a.pointsAwarded === 50 && a.runsLeft === 2, 'new day resets the daily cap')
