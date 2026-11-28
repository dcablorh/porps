import { useEffect, useMemo, useRef, useState } from 'react'
import { Animated, Easing, Pressable, Text, useWindowDimensions, View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { hLight, hMedium, hSuccess, hWarn } from '../haptic'
import { sfx } from '../sfx'
import { C, F, R } from '../tokens'
import { Display, Tag } from '../ui'
import { makeTickRounds, mulberry32, scoreTick, TICK_ROUNDS, type TickRound } from './arcade-logic'

const GAME_W = 330
const H = 150

/** Pre-computed random-walk chart for a round (decoration only; the game is about the tick). */
function chartPath(seed: number, W: number) {
  const rnd = mulberry32(seed)
  let y = H / 2
  let d = ''
  for (let i = 0; i <= 40; i++) {
    y = Math.min(H - 12, Math.max(12, y + (rnd() - 0.5) * 34))
    d += `${i === 0 ? 'M' : 'L'}${((i / 40) * W).toFixed(1)} ${y.toFixed(1)}`
  }
  return d
}

type RoundState = 'ready' | 'running' | 'result'

/** Game 1: TAP when the tick lands in the slot. 10 rounds, shrinking slot, faster tick, combo. */
import { useConsoleLever, useConsolePress, useInConsole } from '../../../console/console-context'

export function TickSniper({ onFinish, onExit }: { onFinish: (score: number) => void; onExit: () => void }) {
  const inConsole = useInConsole()
  const win = useWindowDimensions()
  // Console screen rect is W−28 wide; minus Stage (24) and card (28 + borders) padding.
  const W = inConsole ? Math.min(GAME_W, win.width - 84) : GAME_W
  const [rounds] = useState<TickRound[]>(() => makeTickRounds(Date.now() & 0xffff))
  const [i, setI] = useState(0)
  const [state, setState] = useState<RoundState>('ready')
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [feedback, setFeedback] = useState<{ text: string; good: boolean } | null>(null)
  const [pos] = useState(() => new Animated.Value(0))
  const posNow = useRef(0)
  const comboRef = useRef(0)
  const scoreRef = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const id = pos.addListener(({ value }) => {
      posNow.current = value
    })
    return () => {
      pos.removeListener(id)
      pos.stopAnimation()
      if (timer.current) clearTimeout(timer.current)
    }
  }, [pos])

  const round = rounds[i]
  const path = useMemo(() => chartPath(1000 + i, W), [i, W])

  function finishRound(tapPos: number | null) {
    pos.stopAnimation()
    const r = tapPos === null ? { hit: false, points: 0, combo: 0, accuracy: 0 } : scoreTick(tapPos, round, comboRef.current)
    comboRef.current = r.combo
    scoreRef.current += r.points
    setCombo(r.combo)
    setScore(scoreRef.current)
    setState('result')
    if (r.hit) {
      r.accuracy > 0.8 ? hSuccess() : hLight()
      sfx(r.accuracy > 0.8 ? 'wheel-land' : 'lever-return-tick')
      setFeedback({ text: `${r.accuracy > 0.8 ? 'PERFECT' : 'HIT'} +${r.points}`, good: true })
    } else {
      hWarn()
      sfx('key-locked-thud')
      setFeedback({ text: tapPos === null ? 'TOO LATE' : 'MISSED', good: false })
    }
    timer.current = setTimeout(() => {
      if (i + 1 >= TICK_ROUNDS) onFinish(scoreRef.current)
      else {
        setFeedback(null)
        setI(i + 1)
        setState('ready')
      }
    }, 800)
  }

  function start() {
    pos.setValue(0)
    posNow.current = 0
    setFeedback(null)
    setState('running')
    Animated.timing(pos, { toValue: 1, duration: round.durationMs, easing: Easing.linear, useNativeDriver: false }).start(({ finished }) => {
      if (finished) finishRound(null)
    })
  }

  function onTap() {
    if (state === 'ready') return start()
    if (state === 'running') {
      hMedium()
      finishRound(posNow.current)
    }
  }

  // Console: PressBar TAP (fires on press-in for timing) or lever push ▲ (spec §2, Arcade).
  useConsolePress({ label: state === 'ready' ? 'START' : 'TAP', pill: 'OR PUSH LEVER', instant: true, disabled: state === 'result', onPress: onTap })
  useConsoleLever({ kind: 'momentary', onFire: (p) => (p === 'up' ? onTap() : hWarn()) })

  const left = pos.interpolate({ inputRange: [0, 1], outputRange: [0, W - 4] })
  return (
    <View>
      <View style={{ backgroundColor: C.hiVisYellow, borderRadius: R.md, borderWidth: 2, borderColor: C.inkBlack, padding: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Tag>GAME 1 · TICK SNIPER</Tag>
          <Tag>{`ROUND ${i + 1}/${TICK_ROUNDS}`}</Tag>
        </View>
        <Display size={inConsole ? 24 : 34} style={{ marginVertical: 8 }}>
          {inConsole ? 'PUSH THE LEVER WHEN THE TICK HITS THE SLOT' : 'TAP WHEN THE TICK\nLANDS IN THE SLOT'}
        </Display>
        <View style={{ width: W, height: H, alignSelf: 'center', backgroundColor: C.nightPlate, borderRadius: R.md, borderWidth: 2, borderColor: C.inkBlack, overflow: 'hidden' }}>
          <Svg width={W} height={H}>
            <Path d={path} fill="none" stroke={C.boneWhite} strokeOpacity={0.5} strokeWidth={2} />
            <Rect x={(round.center - round.width / 2) * W} y={0} width={round.width * W} height={H} fill={C.matchaCream} fillOpacity={0.35} />
            <Rect x={(round.center - round.width / 2) * W - 1.5} y={0} width={3} height={H} fill={C.matchaCream} />
            <Rect x={(round.center + round.width / 2) * W - 1.5} y={0} width={3} height={H} fill={C.matchaCream} />
          </Svg>
          <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: 4, backgroundColor: C.hiVisYellow, left, opacity: state === 'ready' ? 0.4 : 1 }} />
          <Text style={{ position: 'absolute', left: 8, top: 6, fontFamily: F.mono, fontWeight: '700', fontSize: 12, color: C.hiVisYellow }}>{`COMBO ×${combo}`}</Text>
          {feedback ? (
            <View style={{ position: 'absolute', alignSelf: 'center', top: H / 2 - 18 }}>
              <Display size={34} color={feedback.good ? C.matchaCream : C.bubblegumPink}>{feedback.text}</Display>
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 12 }}>
          <View>
            <Tag>SCORE</Tag>
            <Display size={44}>{score.toLocaleString('en-US')}</Display>
          </View>
          {inConsole ? <Tag>SEASON PTS ONLY</Tag> : null}
          {inConsole ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={state === 'ready' ? 'Start round' : 'Tap now'}
            onPressIn={onTap}
            style={({ pressed }) => ({ width: 170, height: 76, borderRadius: R.full, backgroundColor: C.inkBlack, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}
          >
            <Display size={28} color={C.hiVisYellow}>
              {state === 'ready' ? 'START' : 'TAP!'}
            </Display>
          </Pressable>
          )}
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Quit run" onPress={onExit} style={{ alignSelf: 'center', marginTop: 12, padding: 10 }}>
        <Text style={{ fontFamily: F.mono, fontSize: 11, fontWeight: '700', color: C.boneWhite, letterSpacing: 0.9 }}>QUIT RUN</Text>
      </Pressable>
    </View>
  )
}
