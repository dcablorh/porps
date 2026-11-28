/** Pure game rules + scoring for the Arcade (no React, no storage) so they can be unit-tested. */

export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ── Game 1: Tick Sniper ──────────────────────────────────────────────────────
export const TICK_ROUNDS = 10
export interface TickRound {
  center: number // 0..1 across the chart
  width: number // 0..1
  durationMs: number // time for the tick to cross the chart
}

export function makeTickRounds(seed: number, n = TICK_ROUNDS): TickRound[] {
  const rnd = mulberry32(seed)
  return Array.from({ length: n }, (_, i) => {
    const width = 0.24 - i * 0.012 // 24% → 13% of the chart
    return { width, center: 0.3 + rnd() * 0.55, durationMs: Math.round(2400 - i * 130) }
  })
}

/** `pos` is where the tick is (0..1). Combo multiplies the NEXT hit, never the one that built it. */
export function scoreTick(pos: number, round: TickRound, combo: number) {
  const half = round.width / 2
  const d = Math.abs(pos - round.center)
  if (d > half) return { hit: false, points: 0, combo: 0, accuracy: 0 }
  const accuracy = 1 - d / half // 1 = dead centre
  const base = 100 + Math.round(accuracy * 100)
  const mult = 1 + 0.25 * Math.min(combo, 6)
  return { hit: true, points: Math.round(base * mult), combo: combo + 1, accuracy }
}

// ── Game 2: Candle Recall ────────────────────────────────────────────────────
export const RECALL_ROUNDS = 3
export const RECALL_CANDLES = 5
export const RECALL_VIEW_MS = [3000, 2200, 1600]
export interface Candle {
  up: boolean
  size: 0 | 1 | 2 // small / medium / large body
}
export const candleId = (c: Candle) => (c.up ? 3 : 0) + c.size
export const candleFromId = (id: number): Candle => ({ up: id >= 3, size: (id % 3) as 0 | 1 | 2 })
export const ALL_CANDLES: Candle[] = [0, 1, 2, 3, 4, 5].map(candleFromId)

export function makeCandles(seed: number, n = RECALL_CANDLES): Candle[] {
  const rnd = mulberry32(seed)
  return Array.from({ length: n }, () => candleFromId(Math.floor(rnd() * 6)))
}

export function scoreRecall(answer: (number | null)[], truth: Candle[]) {
  const correct = truth.reduce((n, c, i) => n + (answer[i] === candleId(c) ? 1 : 0), 0)
  const perfect = correct === truth.length
  return { correct, perfect, points: correct * 100 + (perfect ? 50 : 0) }
}

// ── Ladder, season points, local state ──────────────────────────────────────
export type GameId = 'tick' | 'candle'
export const LADDER: Record<GameId, { score: number; pts: number; badge?: boolean }[]> = {
  tick: [
    { score: 800, pts: 50 },
    { score: 1500, pts: 120 },
    { score: 2500, pts: 300, badge: true },
  ],
  // candle score = total points over 3 rounds (max 3 × 550 = 1650)
  candle: [
    { score: 600, pts: 50 },
    { score: 1100, pts: 120 },
    { score: 1650, pts: 300, badge: true },
  ],
}
export const SCORED_RUNS_PER_DAY = 3

export interface ArcadeState {
  v: 1
  seasonPts: number
  badges: string[]
  best: Record<GameId, number>
  runs: Record<GameId, number>
  day: string
  scoredRunsToday: number
  claimedToday: Record<GameId, number[]> // ladder scores already paid out today
}

export const emptyArcade = (day: string): ArcadeState => ({
  v: 1,
  seasonPts: 0,
  badges: [],
  best: { tick: 0, candle: 0 },
  runs: { tick: 0, candle: 0 },
  day,
  scoredRunsToday: 0,
  claimedToday: { tick: [], candle: [] },
})

/** UTC day key (Accra is UTC+0). */
export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10)

export function applyRun(prev: ArcadeState, game: GameId, score: number, today: string) {
  const st: ArcadeState = JSON.parse(JSON.stringify(prev))
  if (st.day !== today) {
    st.day = today
    st.scoredRunsToday = 0
    st.claimedToday = { tick: [], candle: [] }
  }
  st.runs[game] += 1
  const newBest = score > st.best[game]
  if (newBest) st.best[game] = score
  let pts = 0
  const badges: string[] = []
  const scored = st.scoredRunsToday < SCORED_RUNS_PER_DAY
  if (scored) {
    st.scoredRunsToday += 1
    for (const step of LADDER[game]) {
      if (score >= step.score && !st.claimedToday[game].includes(step.score)) {
        st.claimedToday[game].push(step.score)
        pts += step.pts
        if (step.badge) {
          const b = `${game}-${step.score}`
          if (!st.badges.includes(b)) {
            st.badges.push(b)
            badges.push(b)
          }
        }
      }
    }
  }
  st.seasonPts += pts
  return { state: st, pointsAwarded: pts, newBest, scored, newBadges: badges, runsLeft: Math.max(0, SCORED_RUNS_PER_DAY - st.scoredRunsToday) }
}
