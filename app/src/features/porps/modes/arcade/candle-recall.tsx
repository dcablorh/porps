import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import Svg, { Line, Rect } from 'react-native-svg'
import { hLight, hSelect, hSuccess, hWarn } from '../haptic'
import { sfx } from '../sfx'
import { CARD_SHADOW } from '../../../theme/pop-theme'
import { F, L, R } from '../tokens'
import { Display, Pill, Tag } from '../ui'
import { ALL_CANDLES, candleFromId, candleId, makeCandles, RECALL_CANDLES, RECALL_ROUNDS, RECALL_VIEW_MS, scoreRecall, type Candle } from './arcade-logic'

const BODY_H = [26, 44, 64]

export function CandleShape({ candle, size = 1, dim, hidden }: { candle: Candle; size?: number; dim?: boolean; hidden?: boolean }) {
  const w = 34 * size
  const h = 100 * size
  const body = BODY_H[candle.size] * size
  const top = (h - body) / 2
  // Blue/red reads on paper and matches the sparkline; yellow stays reserved for actions.
  const col = candle.up ? L.blue : L.red
  return (
    <Svg width={w} height={h} opacity={dim ? 0.45 : 1}>
      {hidden ? (
        <Rect x={4} y={h / 2 - 20 * size} width={w - 8} height={40 * size} rx={3} fill="none" stroke={L.line} strokeWidth={2} strokeDasharray="5 4" />
      ) : (
        <>
          <Line x1={w / 2} x2={w / 2} y1={4} y2={h - 4} stroke={col} strokeWidth={3} />
          <Rect x={6 * size} y={top} width={w - 12 * size} height={body} rx={2} fill={col} />
        </>
      )}
    </Svg>
  )
}

type Step = 'ready' | 'show' | 'build' | 'result'

/** Game 2: memorise 5 candles (shape = colour + body size), then rebuild them from the palette. 3 rounds, shorter looks. */
export function CandleRecall({ onFinish, onExit }: { onFinish: (score: number) => void; onExit: () => void }) {
  const [seed] = useState(() => Date.now() & 0xffff)
  const [round, setRound] = useState(0)
  const [step, setStep] = useState<Step>('ready')
  const [answer, setAnswer] = useState<(number | null)[]>(Array(RECALL_CANDLES).fill(null))
  const [total, setTotal] = useState(0)
  const [last, setLast] = useState<ReturnType<typeof scoreRecall> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const truth = useMemo(() => makeCandles(seed + round * 97), [seed, round])

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), [])

  const cursor = answer.findIndex((a) => a === null)

  function show() {
    setAnswer(Array(RECALL_CANDLES).fill(null))
    setLast(null)
    setStep('show')
    hLight()
    timer.current = setTimeout(() => setStep('build'), RECALL_VIEW_MS[round])
  }

  function pick(id: number) {
    if (cursor < 0) return
    hSelect()
    setAnswer((a) => a.map((v, i) => (i === cursor ? id : v)))
  }

  function undo() {
    const idx = cursor < 0 ? RECALL_CANDLES - 1 : cursor - 1
    if (idx < 0) return
    setAnswer((a) => a.map((v, i) => (i === idx ? null : v)))
  }

  function submit() {
    const r = scoreRecall(answer, truth)
    setLast(r)
    setTotal((t) => t + r.points)
    setStep('result')
    r.perfect ? hSuccess() : hWarn()
    sfx(r.perfect ? 'wheel-land' : 'key-locked-thud')
  }

  function next() {
    if (round + 1 >= RECALL_ROUNDS) onFinish(total)
    else {
      setRound(round + 1)
      setStep('ready')
    }
  }

  return (
    <View>
      <View style={{ backgroundColor: L.panel, borderRadius: R.card, padding: 16, ...CARD_SHADOW }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Tag>GAME 2 · CANDLE RECALL</Tag>
          <Tag>{`ROUND ${round + 1}/${RECALL_ROUNDS}`}</Tag>
        </View>
        <Display size={30} style={{ marginVertical: 8 }}>
          {step === 'show' ? 'MEMORISE THEM…' : step === 'build' ? 'REBUILD THEM IN ORDER' : 'MEMORISE 5 CANDLES.\nREBUILD THEM.'}
        </Display>
        <View style={{ backgroundColor: L.panel2, borderRadius: R.md, paddingVertical: 12, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', minHeight: 124 }}>
          {truth.map((c, i) => {
            if (step === 'show' || step === 'result') return <CandleShape key={i} candle={c} size={1} dim={step === 'result' && answer[i] !== candleId(c)} />
            if (step === 'build') return answer[i] === null ? <CandleShape key={i} candle={c} hidden size={1} /> : <CandleShape key={i} candle={candleFromId(answer[i]!)} size={1} />
            return <CandleShape key={i} candle={c} hidden size={1} />
          })}
        </View>
        {step === 'result' && last ? (
          <View style={{ marginTop: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ backgroundColor: last.perfect ? L.yellow : L.panel2, borderRadius: R.full, paddingHorizontal: 10, paddingVertical: 3 }}>
                <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 0.8, color: last.perfect ? L.ink : L.dim }}>
                  {`${last.correct}/${RECALL_CANDLES} CORRECT`}
                </Text>
              </View>
              <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 0.8, color: L.dim }}>{`+${last.points}${last.perfect ? ' · PERFECT' : ''}`}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginTop: 6 }}>
              {answer.map((a, i) => (
                <View key={i} style={{ alignItems: 'center' }}>
                  {a === null ? <Text style={{ height: 50, color: L.text }}>—</Text> : <CandleShape candle={candleFromId(a)} size={0.5} />}
                </View>
              ))}
            </View>
            <Text style={{ fontFamily: F.mono, fontSize: 9, letterSpacing: 0.5, color: L.dim, textAlign: 'center' }}>YOUR ANSWER · DIMMED = WRONG ABOVE</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 0.9, color: L.dim }}>SCORE</Text>
          <Display size={22}>{total.toLocaleString('en-US')}</Display>
        </View>
      </View>

      {step === 'build' ? (
        <View style={{ marginTop: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            {ALL_CANDLES.map((c) => (
              <Pressable
                key={candleId(c)}
                accessibilityRole="button"
                accessibilityLabel={`${c.up ? 'Green' : 'Red'} candle, ${['small', 'medium', 'large'][c.size]} body`}
                onPress={() => pick(candleId(c))}
                style={{ width: 92, height: 120, borderRadius: R.md, backgroundColor: L.panel2, alignItems: 'center', justifyContent: 'center' }}
              >
                <CandleShape candle={c} size={0.95} />
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'center', marginTop: 12 }}>
            <Pill label="UNDO" ghost small onPress={undo} />
            <Pill label="LOCK IT IN" onPress={submit} disabled={cursor >= 0} />
          </View>
        </View>
      ) : null}
      {step === 'ready' ? (
        <View style={{ marginTop: 12, alignItems: 'center' }}>
          <Pill label={round === 0 ? 'SHOW ME THE CANDLES' : 'NEXT ROUND'} onPress={show} />
        </View>
      ) : null}
      {step === 'result' ? (
        <View style={{ marginTop: 12, alignItems: 'center' }}>
          <Pill label={round + 1 >= RECALL_ROUNDS ? 'FINISH' : 'NEXT ROUND'} onPress={next} />
        </View>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Quit run" onPress={onExit} style={{ alignSelf: 'center', marginTop: 12, padding: 10 }}>
        <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 0.9, color: L.dim }}>QUIT RUN</Text>
      </Pressable>
    </View>
  )
}
