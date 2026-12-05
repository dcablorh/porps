import AsyncStorage from '@react-native-async-storage/async-storage'
import { applyRun, dayKey, emptyArcade, SCORED_RUNS_PER_DAY, type ArcadeState, type GameId } from './arcade-logic'

const KEY = 'solgo.arcade.v1'

export async function loadArcade(): Promise<ArcadeState> {
  try {
    const raw = await AsyncStorage.getItem(KEY)
    if (raw) {
      const st = JSON.parse(raw) as ArcadeState
      if (st.v === 1) return st.day === dayKey() ? st : { ...st, day: dayKey(), scoredRunsToday: 0, claimedToday: { tick: [], candle: [] } }
    }
  } catch {
    // corrupt: start fresh
  }
  return emptyArcade(dayKey())
}

export async function recordArcadeRun(game: GameId, score: number) {
  const prev = await loadArcade()
  const res = applyRun(prev, game, score, dayKey())
  await AsyncStorage.setItem(KEY, JSON.stringify(res.state))
  return res
}

export const runsLeftToday = (st: ArcadeState) => Math.max(0, SCORED_RUNS_PER_DAY - st.scoredRunsToday)
