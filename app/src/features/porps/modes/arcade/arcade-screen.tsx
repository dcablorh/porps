import { useCallback, useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { CARD_SHADOW } from '../../../theme/pop-theme'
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

const mono = { fontFamily: F.mono, fontSize: 10, letterSpacing: 0.9 }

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
  // Console: the dial is off in Arcade. Hub/summary: the PressBar or lever ▲ starts Tick Sniper.
  const inConsole = useInConsole()
  const go = view === 'hub' ? () => setView('tick') : view === 'summary' && summary ? () => setView(summary.game) : null
  useConsolePress(
    go
      ? {
          label: view === 'hub' ? 'PLAY' : 'PLAY AGAIN',
          pill: view === 'hub' ? 'TICK SNIPER' : summary?.game === 'tick' ? 'TICK SNIPER' : 'CANDLE RECALL',
          onPress: go,
        }
      : null,
  )
  useConsoleLever(go ? { kind: 'momentary', onFire: (p) => (p === 'up' ? go() : undefined) } : null)
  const nextTier = (g: GameId, score: number) => LADDER[g].find((t) => score < t.score)

  return (
    <Stage>
      <TopBar
        title="ARCADE"
        onBack={view === 'hub' ? onBack : () => setView('hub')}
        titleColor={L.text}
        right={
          inConsole ? (
            <Text style={[mono, { color: L.dim, textAlign: 'right' }]}>{`FREE · ${left} RUN${left === 1 ? '' : 'S'} LEFT`}</Text>
          ) : undefined
        }
      />
      {inConsole && view !== 'hub' ? (
        <View style={{ alignSelf: 'flex-start', marginBottom: 8 }}>
          <Pill small ghost label="← ARCADE" onPress={() => setView('hub')} />
        </View>
      ) : null}
      {/* Season strip: the only gamified row on the hub. */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
          display: inConsole ? 'none' : 'flex',
        }}
      >
        <View style={{ backgroundColor: L.yellow, borderRadius: R.full, paddingHorizontal: 12, paddingVertical: 5 }}>
          <Text style={[mono, { color: L.ink }]}>{`SEASON ${state.seasonPts.toLocaleString('en-US')} PTS`}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ backgroundColor: L.panel, borderRadius: R.full, paddingHorizontal: 10, paddingVertical: 5 }}>
            <Text style={[mono, { color: L.text }]}>{`🏅 ${state.badges.length}`}</Text>
          </View>
          <View style={{ backgroundColor: L.panel, borderRadius: R.full, paddingHorizontal: 10, paddingVertical: 5 }}>
            <Text style={[mono, { color: L.dim }]}>{`${left} RUN${left === 1 ? '' : 'S'}`}</Text>
          </View>
        </View>
      </View>

      {view === 'tick' ? <TickSniper onFinish={(s) => finish('tick', s)} onExit={() => setView('hub')} /> : null}
      {view === 'candle' ? <CandleRecall onFinish={(s) => finish('candle', s)} onExit={() => setView('hub')} /> : null}

      {view === 'summary' && summary ? (
        <View style={{ gap: 12 }}>
          {/* Result card: Highlighter when it beat the best, paper otherwise. */}
          <View
            style={{
              backgroundColor: summary.newBest ? L.yellow : L.panel,
              borderRadius: R.card,
              padding: 18,
              ...(summary.newBest ? {} : CARD_SHADOW),
            }}
          >
            <View
              style={{
                alignSelf: 'flex-start',
                backgroundColor: summary.newBest ? 'rgba(0,0,0,0.1)' : L.panel2,
                borderRadius: R.full,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text style={[mono, { color: summary.newBest ? L.ink : L.dim }]}>
                {`${summary.game === 'tick' ? 'TICK SNIPER' : 'CANDLE RECALL'} · RUN COMPLETE`}
              </Text>
            </View>
            <Display size={64} style={{ marginTop: 8 }}>
              {summary.score.toLocaleString('en-US')}
            </Display>
            <Text style={[mono, { color: L.dim, marginTop: 2 }]}>
              {summary.newBest ? 'NEW PERSONAL BEST' : `BEST ${state.best[summary.game].toLocaleString('en-US')}`}
            </Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
              {summary.scored ? (
                <View style={{ backgroundColor: summary.newBest ? L.ink : L.yellow, borderRadius: R.full, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <Text style={[mono, { color: summary.newBest ? L.panel : L.ink }]}>{`+${summary.pts} PTS`}</Text>
                </View>
              ) : (
                <View style={{ backgroundColor: L.panel2, borderRadius: R.full, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <Text style={[mono, { color: L.dim }]}>PRACTICE RUN</Text>
                </View>
              )}
              {summary.badges.map((b) => (
                <View key={b} style={{ backgroundColor: L.blue, borderRadius: R.full, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <Text style={[mono, { color: '#ffffff' }]}>{`🏅 ${b}`}</Text>
                </View>
              ))}
            </View>
            {!summary.scored ? (
              <Text style={[mono, { color: L.dim, marginTop: 8 }]}>DAILY SCORED RUNS USED · NO POINTS AWARDED</Text>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 2 }}>
              <Pill label="PLAY AGAIN" onPress={() => setView(summary.game)} />
            </View>
            <View style={{ flex: 1 }}>
              <Pill label="HUB" ghost onPress={() => setView('hub')} />
            </View>
          </View>
        </View>
      ) : null}

      {view === 'hub' ? (
        <View style={{ gap: 12 }}>
          {/* Game 1 — the hero tile, full Highlighter wash on the action. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Play Tick Sniper"
            onPress={() => setView('tick')}
            style={{ backgroundColor: L.panel, borderRadius: R.card, padding: 16, ...CARD_SHADOW }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ backgroundColor: L.mint, borderRadius: R.full, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text style={[mono, { color: L.text }]}>GAME 1 · TICK SNIPER</Text>
              </View>
              <Text style={[mono, { color: L.dim }]}>10 ROUNDS</Text>
            </View>
            <Display size={30} style={{ marginTop: 10 }}>{'TAP WHEN THE TICK\nLANDS IN THE SLOT'}</Display>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 12 }}>
              <View>
                <Text style={[mono, { color: L.dim }]}>BEST</Text>
                <Display size={34}>{state.best.tick.toLocaleString('en-US')}</Display>
              </View>
              <View style={{ backgroundColor: L.yellow, borderRadius: R.full, paddingHorizontal: 24, paddingVertical: 12 }}>
                <Display size={20} color={L.ink}>
                  PLAY
                </Display>
              </View>
            </View>
          </Pressable>

          {/* Game 2 — Signal Blue accents so the two tiles read as different games. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Play Candle Recall"
            onPress={() => setView('candle')}
            style={{
              backgroundColor: L.panel,
              borderRadius: R.card,
              padding: 16,
              flexDirection: 'row',
              gap: 12,
              alignItems: 'center',
              ...CARD_SHADOW,
            }}
          >
            <View
              style={{
                backgroundColor: L.mint,
                borderRadius: R.md,
                padding: 8,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 2,
              }}
            >
              <CandleShape candle={{ up: true, size: 1 }} size={0.5} />
              <CandleShape candle={{ up: false, size: 0 }} size={0.5} />
              <CandleShape candle={{ up: true, size: 2 }} size={0.5} />
              <CandleShape candle={{ up: false, size: 1 }} size={0.5} hidden />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[mono, { color: L.blue }]}>GAME 2 · CANDLE RECALL</Text>
              <Display size={20} style={{ marginTop: 4 }}>{`MEMORISE ${RECALL_CANDLES} CANDLES.\nREBUILD THEM.`}</Display>
              <Text style={[mono, { color: L.dim, marginTop: 4 }]}>
                {`BEST ${state.best.candle.toLocaleString('en-US')} / 1,650`}
              </Text>
            </View>
            <Text style={{ fontSize: 18, color: L.violet }}>›</Text>
          </Pressable>

          {/* Ladder: flat rows, the next tier marked with a yellow chip. */}
          <View style={{ backgroundColor: L.panel, borderRadius: R.card, padding: 16, ...CARD_SHADOW }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
              <Text style={[mono, { color: L.dim }]}>TODAY&apos;S LADDER</Text>
              <Text style={[mono, { color: L.dim }]}>SCORE → PTS</Text>
            </View>
            {(['tick', 'candle'] as GameId[]).map((g) => (
              <View key={g} style={{ marginTop: 10 }}>
                <Text style={[mono, { color: L.text }]}>{g === 'tick' ? 'TICK SNIPER' : 'CANDLE RECALL'}</Text>
                {LADDER[g].map((t) => {
                  const done = state.claimedToday[g].includes(t.score)
                  const goal = nextTier(g, state.best[g])
                  const next = goal?.score === t.score
                  return (
                    <View
                      key={t.score}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingVertical: 8,
                        borderTopWidth: 1,
                        borderColor: L.line,
                        marginTop: 4,
                      }}
                    >
                      <Display size={20} color={done ? L.dim : L.text}>{`≥ ${t.score.toLocaleString('en-US')}`}</Display>
                      <View
                        style={{
                          backgroundColor: done ? L.panel2 : next ? L.yellow : 'transparent',
                          borderRadius: R.full,
                          paddingHorizontal: 10,
                          paddingVertical: 3,
                        }}
                      >
                        <Text style={[mono, { color: done ? L.dim : next ? L.ink : L.dim }]}>
                          {`+${t.pts}${t.badge ? ' 🏅' : ''}${done ? ' ✓' : ''}`}
                        </Text>
                      </View>
                    </View>
                  )
                })}
              </View>
            ))}
          </View>
          <NoticeLine center>POINTS AND BADGES STAY ON THIS DEVICE · NO PLAY CREDITS ARE MINTED · NO CASH VALUE</NoticeLine>
        </View>
      ) : null}
    </Stage>
  )
}
