import { useCallback, useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { F, L, R } from '../tokens'
import { Display, NoticeLine, Pill, Plate, Stage, Tag, TopBar } from '../ui'
import { CandleRecall, CandleShape } from './candle-recall'
import { dayKey, emptyArcade, LADDER, RECALL_CANDLES, type ArcadeState, type GameId } from './arcade-logic'
import { loadArcade, recordArcadeRun, runsLeftToday } from './arcade-storage'
import { TickSniper } from './tick-sniper'
import { useConsoleLever, useConsolePress, useInConsole } from '../../../console/console-context'

type View_ = 'hub' | 'tick' | 'candle' | 'summary'

interface Summary {
  game: GameId
  score: number
  pts: number
  newBest: boolean
  scored: boolean
  badges: string[]
}

const mono = { fontFamily: F.mono, fontSize: 11, letterSpacing: 0.9 }

/** Offline skill games. No stake, no wallet, no on-chain calls. Scores and season points stay on this device. */
export function ArcadeScreen({ onBack }: { onBack?: () => void }) {
  const [state, setState] = useState<ArcadeState>(() => emptyArcade(dayKey()))
  const [view, setView] = useState<View_>('hub')
  const [summary, setSummary] = useState<Summary | null>(null)

  useEffect(() => {
    loadArcade().then(setState)
  }, [])

  const finish = useCallback(async (game: GameId, score: number) => {
    const res = await recordArcadeRun(game, score)
    setState(res.state)
    setSummary({ game, score, pts: res.pointsAwarded, newBest: res.newBest, scored: res.scored, badges: res.newBadges })
    setView('summary')
  }, [])

  const left = runsLeftToday(state)
  // Console (spec §2): StakeDial is off in Arcade. Hub/summary: PressBar or lever ▲ starts Tick Sniper.
  const inConsole = useInConsole()
  const go = view === 'hub' ? () => setView('tick') : view === 'summary' && summary ? () => setView(summary.game) : null
  useConsolePress(go ? { label: view === 'hub' ? 'PLAY' : 'PLAY AGAIN', pill: view === 'hub' ? 'TICK SNIPER' : summary?.game === 'tick' ? 'TICK SNIPER' : 'CANDLE RECALL', onPress: go } : null)
  useConsoleLever(go ? { kind: 'momentary', onFire: (p) => (p === 'up' ? go() : undefined) } : null)
  const nextTier = (g: GameId, score: number) => LADDER[g].find((t) => score < t.score)

  return (
    <Stage>
      <TopBar
        title="ARCADE"
        onBack={view === 'hub' ? onBack : () => setView('hub')}
        titleColor={L.text}
        right={inConsole ? <Text style={[mono, { color: L.dim, textAlign: 'right' }]}>{`FREE · ${left} RUN${left === 1 ? '' : 'S'} LEFT`}</Text> : undefined}
      />
      {inConsole && view !== 'hub' ? (
        <View style={{ alignSelf: 'flex-start', marginBottom: 8 }}>
          <Pill small ghost label="← ARCADE" onPress={() => setView('hub')} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12, display: inConsole ? 'none' : 'flex' }}>
        <Text style={[mono, { color: L.text }]}>FREE · SKILL ONLY · NO STAKE</Text>
        <Text style={[mono, { color: L.brand }]}>{`${left} RUN${left === 1 ? '' : 'S'} LEFT TODAY`}</Text>
      </View>

      {view === 'tick' ? <TickSniper onFinish={(s) => finish('tick', s)} onExit={() => setView('hub')} /> : null}
      {view === 'candle' ? <CandleRecall onFinish={(s) => finish('candle', s)} onExit={() => setView('hub')} /> : null}

      {view === 'summary' && summary ? (
        <View style={{ gap: 12 }}>
          <Plate>
            <View style={{ backgroundColor: L.panel, borderRadius: R.md, borderWidth: 1.5, borderColor: L.yellow, padding: 16 }}>
              <Tag>{summary.game === 'tick' ? 'TICK SNIPER' : 'CANDLE RECALL'} · RUN COMPLETE</Tag>
              <Display size={64}>{summary.score.toLocaleString('en-US')}</Display>
              <Text style={[mono, { color: L.text }]}>{summary.newBest ? 'NEW PERSONAL BEST' : `BEST ${state.best[summary.game].toLocaleString('en-US')}`}</Text>
              <Text style={[mono, { color: L.text, marginTop: 8 }]}>
                {summary.scored ? (summary.pts > 0 ? `+${summary.pts} SEASON PTS${summary.badges.length ? ' · BADGE UNLOCKED' : ''}` : 'NO NEW LADDER TIER REACHED TODAY') : 'PRACTICE RUN: DAILY SCORED RUNS USED, NO PTS'}
              </Text>
            </View>
          </Plate>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Pill label="PLAY AGAIN" onPress={() => setView(summary.game)} />
            </View>
            <View style={{ flex: 1 }}>
              <Pill label="ARCADE" ghost onPress={() => setView('hub')} />
            </View>
          </View>
        </View>
      ) : null}

      {view === 'hub' ? (
        <View style={{ gap: 14 }}>
          <Plate>
            <Pressable accessibilityRole="button" accessibilityLabel="Play Tick Sniper" onPress={() => setView('tick')} style={{ backgroundColor: L.panel, borderRadius: R.md, borderWidth: 1.5, borderColor: L.yellow, padding: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Tag>GAME 1 · TICK SNIPER</Tag>
                <Tag>10 ROUNDS</Tag>
              </View>
              <Display size={34} style={{ marginTop: 6 }}>{'TAP WHEN THE TICK\nLANDS IN THE SLOT'}</Display>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 10 }}>
                <View>
                  <Tag>BEST</Tag>
                  <Display size={36}>{state.best.tick.toLocaleString('en-US')}</Display>
                </View>
                <View style={{ backgroundColor: L.brand, borderRadius: R.full, borderWidth: 2, borderColor: L.line, borderBottomWidth: 5, borderBottomColor: '#1c1c1c', paddingHorizontal: 22, paddingVertical: 12 }}>
                  <Display size={20} color={L.onBrand}>PLAY</Display>
                </View>
              </View>
            </Pressable>
          </Plate>

          <Pressable accessibilityRole="button" accessibilityLabel="Play Candle Recall" onPress={() => setView('candle')} style={{ backgroundColor: L.panel, borderRadius: R.md, borderWidth: 1.5, borderColor: L.green, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={{ backgroundColor: L.panel, borderRadius: R.md, borderWidth: 2, borderColor: L.line, padding: 6, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <CandleShape candle={{ up: true, size: 1 }} size={0.5} />
              <CandleShape candle={{ up: false, size: 0 }} size={0.5} />
              <CandleShape candle={{ up: true, size: 2 }} size={0.5} />
              <CandleShape candle={{ up: false, size: 1 }} size={0.5} hidden />
            </View>
            <View style={{ flex: 1 }}>
              <Tag>GAME 2 · CANDLE RECALL</Tag>
              <Display size={22}>{`MEMORISE ${RECALL_CANDLES} CANDLES.\nREBUILD THEM.`}</Display>
              <Text style={[mono, { color: L.dim, marginTop: 2 }]}>{`BEST ${state.best.candle.toLocaleString('en-US')} / 1,650`}</Text>
            </View>
          </Pressable>

          <View style={{ backgroundColor: L.panel2, borderRadius: R.md, borderWidth: 2, borderColor: L.line, padding: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[mono, { color: L.brand }]}>TODAY&apos;S LADDER</Text>
              <Text style={[mono, { color: L.text, opacity: 0.7 }]}>SCORE → SEASON PTS</Text>
            </View>
            {(['tick', 'candle'] as GameId[]).map((g) => (
              <View key={g} style={{ marginTop: 8 }}>
                <Text style={[mono, { color: L.text, opacity: 0.7 }]}>{g === 'tick' ? 'TICK SNIPER' : 'CANDLE RECALL'}</Text>
                {LADDER[g].map((t) => {
                  const done = state.claimedToday[g].includes(t.score)
                  const goal = nextTier(g, state.best[g])
                  return (
                    <View key={t.score} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderTopWidth: 1, borderStyle: 'dashed', borderColor: L.line, marginTop: 4 }}>
                      <Display size={22} color={L.text}>{`≥ ${t.score.toLocaleString('en-US')}`}</Display>
                      <Text style={[mono, { color: done ? L.text : goal?.score === t.score ? L.brand : L.text, opacity: done ? 1 : 0.8, alignSelf: 'center' }]}>
                        {`+${t.pts} PTS${t.badge ? ' · BADGE' : ''}${done ? ' ✓' : ''}`}
                      </Text>
                    </View>
                  )
                })}
              </View>
            ))}
            <Text style={[mono, { color: L.brand, marginTop: 10 }]}>{`SEASON POINTS ${state.seasonPts.toLocaleString('en-US')} · BADGES ${state.badges.length}`}</Text>
          </View>
          <NoticeLine center>
            POINTS AND BADGES STAY ON THIS DEVICE · NO PLAY CREDITS ARE MINTED · NO CASH VALUE
          </NoticeLine>
        </View>
      ) : null}
    </Stage>
  )
}
