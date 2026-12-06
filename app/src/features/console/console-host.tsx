/**
 * The neon handheld host: the translucent shell, the screen (header + mode content + the instruction strip beside the
 * red key's notch), two CALL keys, the red ACTION key, the stake wheel and window, MENU and HOME. Mode screens render as
 * children and register what the keys do through console-context. HOME shows the game list on screen; a settled round
 * shows the win / loss screen. The whole device carries the win shake and loss wobble (spec §8 rows 15–16).
 */
import { usePlayerWallet } from '../session/use-player-wallet'
import { useSession } from '../session/session-store'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { isEnabled } from '../../config/features'
import { useBalanceQuery } from '../account/data-access/use-balance-query'
import { usePrefsState } from '../porps/data-access/player-prefs'
import { hDetent, hLight, hSelect } from '../porps/modes/haptic'
import { LAMPORTS_PER_PLAY } from '../porps/modes/units'
import { preloadSfx, sfx } from '../porps/modes/sfx'
import { F, L } from '../porps/modes/tokens'
import { BalanceChip } from '../porps/modes/ui'
import { SessionPill } from '../session/session-ui'
import { UpdateBanner } from '../update/update-ui'
import { useFeeBps, useOnChainPrice } from '../porps/modes/use-mode-chain'
import { ComingSoonCard } from '../porps/ui/porps-ui-coming-soon'
import { ConsoleProvider, rememberMode, useConsoleProviderState } from './console-context'
import { onResultFx } from './console-fx'
import { consoleGeometry } from './console-geometry'
import { CoachTour, ControlTip, HelpSheet, HintStrip, useTourSeen, type TipState } from './console-guide'
import { CONTROL_TIPS, TOUR_STEPS, defaultHint, disabledReason, type ControlId } from './console-help'
import { ConsoleMenu } from './console-menu'
import { CART_COLOR, CONSOLE_MODES, FEE_BUFFER_LAMPORTS, LUCKY_FIXED_STAKE, STAKE_ITEMS, type ConsoleModeKey, type DialItem, type LeverFire } from './console-modes'
import { ConsoleShell } from './console-shell'
import { useReduceMotion } from './motion'
import { ActionKey, CallKey, PillKey, StakeWheel, StakeWindow } from './deck'
import { GameList, ResultScreen, useResult } from './console-screens'
import { TiltProvider, useDeviceTilt } from './tilt'
import { TILT_DEG, TILT_PARALLAX_DP } from './tilt-math'
import { liveStyles, SHELL } from '../theme/pop-theme'

const ScreenBody = memo(function ScreenBody({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1 }}>{children}</View>
})

/** Win shake (420ms) and loss wobble (620ms) on the whole device, plus the loss desaturate overlay. */
function useResultFx(enabled: boolean) {
  const [shake] = useState(() => new Animated.Value(0))
  const [wobble] = useState(() => new Animated.Value(0))
  const [veil] = useState(() => new Animated.Value(0))
  const on = useRef(enabled)
  useEffect(() => {
    on.current = enabled
  }, [enabled])
  useEffect(
    () =>
      onResultFx((won) => {
        if (!on.current) return
        if (won) {
          shake.setValue(0)
          Animated.timing(shake, { toValue: 7, duration: 420, easing: Easing.linear, useNativeDriver: true }).start()
        } else {
          wobble.setValue(0)
          veil.setValue(0)
          Animated.timing(wobble, { toValue: 1, duration: 620, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start()
          Animated.sequence([
            Animated.timing(veil, { toValue: 1, duration: 120, useNativeDriver: true }),
            Animated.timing(veil, { toValue: 0, duration: 500, useNativeDriver: true }),
          ]).start()
        }
      }),
    [shake, wobble, veil],
  )
  const k7 = [0, 1, 2, 3, 4, 5, 6, 7]
  const k5 = [0, 0.2, 0.4, 0.6, 0.8, 1]
  const style = {
    transform: [
      { translateX: shake.interpolate({ inputRange: k7, outputRange: [0, 0, -6, 6, -4, 4, -2, 0] }) },
      { rotate: shake.interpolate({ inputRange: k7, outputRange: ['0deg', '0deg', '-1deg', '1deg', '-0.6deg', '0.6deg', '-0.2deg', '0deg'] }) },
      { translateY: wobble.interpolate({ inputRange: k5, outputRange: [0, 2, 2, 1, 0.5, 0] }) },
      { rotate: wobble.interpolate({ inputRange: k5, outputRange: ['0deg', '-2.4deg', '1.8deg', '-1deg', '0.4deg', '0deg'] }) },
    ],
  }
  return { style, veil }
}

export function ConsoleHost({ mode, children }: { mode: ConsoleModeKey; children: ReactNode }) {
  const { width: W, height: H } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const g = useMemo(() => consoleGeometry(W, H, { top: insets.top, bottom: insets.bottom }), [W, H, insets.top, insets.bottom])
  const { slots, ctx } = useConsoleProviderState()
  const prefsState = usePrefsState()
  const prefs = prefsState.prefs
  const lowData = prefs.lowData
  // Preload the cue players once the saved prefs are in and sounds are on (no-op while off / Low-data).
  useEffect(() => {
    if (prefsState.loaded && prefs.sounds && !prefs.lowData) preloadSfx()
  }, [prefsState.loaded, prefs.sounds, prefs.lowData])
  const reduce = useReduceMotion()
  const fx = useResultFx(!lowData && !reduce)
  // Accelerometer tilt (row 13b): visual only; off on Low-data and reduce-motion.
  const { tilt, touchProps } = useDeviceTilt(!lowData && !reduce)
  const tiltStyle = {
    transform: [
      { perspective: 1100 },
      { rotateX: tilt.pitch.interpolate({ inputRange: [-1, 1], outputRange: [`${-TILT_DEG}deg`, `${TILT_DEG}deg`] }) },
      { rotateY: tilt.roll.interpolate({ inputRange: [-1, 1], outputRange: [`${-TILT_DEG}deg`, `${TILT_DEG}deg`] }) },
    ],
  }
  const parallax = {
    transform: [
      { translateX: tilt.roll.interpolate({ inputRange: [-1, 1], outputRange: [TILT_PARALLAX_DP, -TILT_PARALLAX_DP] }) },
      { translateY: tilt.pitch.interpolate({ inputRange: [-1, 1], outputRange: [-TILT_PARALLAX_DP, TILT_PARALLAX_DP] }) },
    ],
  }
  const balance = useBalanceQuery()
  const price = useOnChainPrice()
  const config = useFeeBps()
  const [menu, setMenu] = useState(false)
  // Session-aware: with an active session `account` is the session key, so no "connect wallet" nag.
  const { account } = usePlayerWallet()
  const session = useSession()

  // Discoverability: long-press tooltips, the first-run tour and the per-mode help sheet.
  const [tip, setTip] = useState<TipState | null>(null)
  // Each new tip is a new object, so the effect restarts the 3.6s hide timer on every show.
  useEffect(() => {
    if (!tip) return
    const t = setTimeout(() => setTip(null), 3600)
    return () => clearTimeout(t)
  }, [tip])
  const showTip = (id: ControlId, x: number, y: number) => {
    hDetent()
    setTip({ text: CONTROL_TIPS[id], x, y })
  }
  const [help, setHelp] = useState(false)
  const [tourSeen, setTourSeen] = useTourSeen()
  // The first-run tour starts on its own until it is finished or skipped; no effect needed to start it.
  const [tourStep, setTourStep] = useState<number | null>(null)
  const [tourClosed, setTourClosed] = useState(false)
  const activeTourStep = tourStep ?? (tourSeen === false && !tourClosed ? 0 : null)
  const endTour = () => {
    setTourStep(null)
    setTourClosed(true)
    setTourSeen(true)
  }

  const modeIndex = Math.max(0, CONSOLE_MODES.findIndex((m) => m.value === mode))
  // HOME shows the game list; the keys and wheel move the highlight and the red key plays it.
  const [home, setHome] = useState(false)
  const [pick, setPick] = useState(modeIndex)
  const openHome = () => {
    setPick(modeIndex)
    setHome((h) => !h)
  }
  const play = (i: number) => {
    setHome(false)
    const key = CONSOLE_MODES[i].value
    if (key !== mode) {
      hLight()
      sfx('mode-switch-whoosh')
      router.replace(`/mode/${key}`)
    }
  }
  const result = useResult(!lowData && !reduce)
  // Row 12 (Pop Trade motion): the new mode's screen pops in, fade + scale 0.96 → 1 with a small spring, under 250ms.
  const [fade] = useState(() => new Animated.Value(1))
  useEffect(() => {
    void rememberMode(mode)
    if (lowData || reduce) return
    fade.setValue(0)
    Animated.spring(fade, { toValue: 1, damping: 14, stiffness: 320, mass: 0.6, useNativeDriver: true }).start()
  }, [modeIndex, mode, fade, lowData, reduce])

  const enabled = isEnabled(mode)
  const locked = !!slots.locked?.on
  const offline = price.isError
  const paused = !!config.data?.paused
  const lamports = balance.data != null ? Number(balance.data) : null

  // StakeKnob (spec §4.1): skip stakes above balance + fee buffer; Lucky = 25 chip only; Arcade off.
  const stakeAllowed = (i: number) => lamports === null || STAKE_ITEMS[i].value * 1_000_000 + FEE_BUFFER_LAMPORTS <= lamports
  const stakeValue = mode === 'lucky' ? LUCKY_FIXED_STAKE : ctx.stakes[mode]
  const stakeIndex = Math.max(0, STAKE_ITEMS.findIndex((s) => s.value === stakeValue))
  const stakeOff = mode === 'arcade' || !enabled
  const stakeLine =
    mode === 'arcade'
      ? 'FREE PRACTICE · NO STAKE'
      : `STAKE ${stakeValue} PLAY = ${((stakeValue * LAMPORTS_PER_PLAY) / 1e9).toFixed(3)} SOL · GH₵ —`

  const lever = slots.lever
  const press =
    !enabled
      ? { label: 'COMING SOON', disabled: true }
      : mode !== 'arcade' && !locked && paused
        ? { label: 'PAUSED', disabled: true }
        : mode !== 'arcade' && !locked && offline
          ? { label: 'WAITING FOR PRICES', disabled: true }
          : (slots.press ?? { label: CONSOLE_MODES[modeIndex].title, disabled: true })

  // One plain-words line under the screen: why the BET key is grey, else what to do next.
  const reason = 'disabled' in press && press.disabled ? disabledReason(press.label) : null
  const needWallet = !account && session.status === 'none' && mode !== 'arcade' && enabled
  const hint = reason
    ? { text: reason, warn: true }
    : needWallet
      ? { text: 'Connect a wallet to bet: press CONNECT WALLET below.', warn: true }
      : { text: slots.hint?.text ?? defaultHint(mode, lever?.kind === 'latched' ? lever.value : null), warn: slots.hint?.tone === 'warn' }
  const tipAt = (id: ControlId, x: number, y: number) => () => showTip(id, x, y)
  const words = callWords(mode)
  const latched = lever?.kind === 'latched' ? lever.value : null
  const callOff = !lever || locked || !enabled
  const call = (dir: LeverFire) => {
    if (!lever) return
    if (lever.kind === 'momentary') return lever.onFire(dir)
    // Pressing the latched side again releases it (Up/Down has a neutral; Moonshot ignores neutral).
    lever.onChange(lever.value === dir ? 'neutral' : dir)
  }
  const step = (d: -1 | 1) => {
    hSelect()
    setPick((i) => Math.min(CONSOLE_MODES.length - 1, Math.max(0, i + d)))
  }
  const dismissResult = result.shown ? result.dismiss : null

  return (
    <View style={{ flex: 1, backgroundColor: SHELL.stage, overflow: 'hidden' }} testID={`console-${mode}`} onTouchStart={() => tip && setTip(null)}>
      <TiltProvider tilt={tilt}>
        <Animated.View style={[StyleSheet.absoluteFill, tiltStyle]} {...touchProps}>
          <Animated.View style={[StyleSheet.absoluteFill, fx.style]}>
            <ConsoleShell g={g} lowData={lowData} cartColor={CART_COLOR[mode]} />

            {/* screen content, above the notch */}
            <View style={[s.screen, { left: g.content.x, top: g.content.y, width: g.content.w, height: g.content.h, borderTopLeftRadius: g.screen.r, borderTopRightRadius: g.screen.r }]}>
              <Animated.View style={[{ flex: 1 }, parallax]}>
                <View style={s.header}>
                  <View style={s.status}>
                    <View style={[s.statusDot, { backgroundColor: offline || paused ? L.red : L.green }]} />
                    <Text style={s.statusText} numberOfLines={1}>
                      {home ? 'Select game' : offline ? 'Prices paused' : paused ? 'Game paused' : 'Solana devnet'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <SessionPill onHold={(x, y) => showTip('session', x, y)} />
                    {session.status === 'none' ? (
                      <View style={[s.modeTag, { borderColor: mode === 'arcade' ? L.mint : L.yellow }]}>
                        <Text style={[s.modeTagText, { color: mode === 'arcade' ? L.mint : L.yellow }]}>{mode === 'arcade' ? 'FOR FUN' : 'STAKED'}</Text>
                      </View>
                    ) : null}
                    <View style={{ transform: [{ scale: 0.8 }], marginRight: -8 }}>
                      <BalanceChip lamports={balance.data ?? null} />
                    </View>
                  </View>
                </View>
                <UpdateBanner />
                <ConsoleProvider value={ctx}>
                  <Animated.View style={{ flex: 1, opacity: fade, transform: [{ scale: fade.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
                    <ScreenBody>
                      {enabled ? (
                        children
                      ) : (
                        <View style={{ padding: 14 }}>
                          <ComingSoonCard full title={CONSOLE_MODES[modeIndex].title} />
                        </View>
                      )}
                    </ScreenBody>
                  </Animated.View>
                </ConsoleProvider>
              </Animated.View>
              {home ? <GameList current={modeIndex} pick={pick} onPick={setPick} onPlay={play} /> : null}
              {result.shown ? <ResultScreen result={result.shown} anim={result.anim} onDismiss={result.dismiss} /> : null}
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,77,77,0.16)', opacity: fx.veil }]} />
            </View>

            {/* instruction strip, left of the red key's notch */}
            <View style={{ position: 'absolute', left: g.strip.x, top: g.strip.y, width: g.strip.w, height: g.strip.h }}>
              <HintStrip
                text={home ? 'Move with ▲ ▼ or the wheel, then press PLAY.' : dismissResult ? 'Press any key to continue.' : hint.text}
                warn={!home && !dismissResult && hint.warn}
                stake={stakeLine}
                onHelp={() => setHelp(true)}
              />
            </View>

            <CallKey
              testID="console-up"
              rect={g.up}
              depth={g.depth}
              dir="up"
              label={home ? 'PREV' : words.up}
              a11y={home ? 'Previous game' : words.upA11y}
              selected={!home && latched === 'up'}
              muted={!home && latched === 'down'}
              disabled={!home && !dismissResult && (callOff || !words.up)}
              lowData={lowData}
              instant={mode === 'arcade' && !home}
              onPress={() => (dismissResult ? dismissResult() : home ? step(-1) : call('up'))}
              onHold={tipAt('call', g.up.x + g.up.w, g.up.y - 6)}
            />
            <CallKey
              testID="console-down"
              rect={g.down}
              depth={g.depth}
              dir="down"
              label={home ? 'NEXT' : words.down}
              a11y={home ? 'Next game' : words.downA11y}
              selected={!home && latched === 'down'}
              muted={!home && latched === 'up'}
              disabled={!home && !dismissResult && (callOff || !words.down)}
              lowData={lowData}
              onPress={() => (dismissResult ? dismissResult() : home ? step(1) : call('down'))}
              onHold={tipAt('call', g.down.x, g.down.y - 6)}
            />

            <ActionKey
              testID="console-press"
              rect={g.act}
              depth={g.depth}
              lowData={lowData}
              a11y={press.a11y ?? (press.pill ? `${press.label}, ${press.pill}` : press.label)}
              {...(dismissResult
                ? { label: 'CONTINUE', onPress: dismissResult, a11y: 'Continue' }
                : home
                  ? { label: 'PLAY', pill: CONSOLE_MODES[pick].title, onPress: () => play(pick), a11y: `Play ${CONSOLE_MODES[pick].title}` }
                  : press)}
              onHold={tipAt('press', g.act.x + g.act.w / 2, g.act.y)}
            />

            <StakeWheel
              rect={g.wheel}
              items={(home ? CONSOLE_MODES : STAKE_ITEMS) as DialItem<ConsoleModeKey | number>[]}
              index={home ? CONSOLE_MODES.length - 1 - pick : stakeIndex}
              onIndex={(i) => (home ? setPick(CONSOLE_MODES.length - 1 - i) : ctx.setStake(mode, STAKE_ITEMS[i].value))}
              off={!home && stakeOff}
              disabled={!home && (stakeOff || locked || mode === 'lucky')}
              isAllowed={home ? undefined : stakeAllowed}
              lowData={lowData}
              onHold={tipAt('stake', g.wheel.x, g.wheel.y)}
            />
            <StakeWindow rect={g.stakeWin} off={stakeOff} value={String(stakeValue)} prev={stakeIndex > 0 && mode !== 'lucky' ? STAKE_ITEMS[stakeIndex - 1].label : undefined} />

            <PillKey testID="console-menu" rect={g.menu} depth={g.depth} label="MENU" lowData={lowData} a11y="Menu: wallet, bets, ranks, settings" onPress={() => setMenu(true)} onHold={tipAt('menu', g.menu.x + g.menu.w / 2, g.menu.y)} />
            <PillKey testID="console-home" rect={g.home} depth={g.depth} label="HOME" active={home} lowData={lowData} a11y="Home: pick a game" onPress={openHome} onHold={tipAt('home', g.home.x + g.home.w / 2, g.home.y)} />
          </Animated.View>
        </Animated.View>
      </TiltProvider>
      <ControlTip tip={tip} W={g.W} H={g.H} />
      {activeTourStep !== null ? <CoachTour g={g} step={activeTourStep} onSkip={endTour} onNext={() => (activeTourStep + 1 >= TOUR_STEPS.length ? endTour() : setTourStep(activeTourStep + 1))} /> : null}

      <ConsoleMenu visible={menu} onClose={() => setMenu(false)} />
      <HelpSheet
        mode={mode}
        visible={help}
        onClose={() => setHelp(false)}
        onReplay={() => {
          setHelp(false)
          setTourStep(0)
        }}
      />
      <StatusBar style={SHELL.statusBar} />
    </View>
  )
}

/** What the two call keys say and do in each mode. An empty word means that key is not used. */
function callWords(mode: ConsoleModeKey) {
  switch (mode) {
    case 'updown':
      return { up: 'UP', down: 'DOWN', upA11y: 'Call up', downA11y: 'Call down' }
    case 'range':
      return { up: 'TIGHTER', down: 'WIDER', upA11y: 'Tighten the band', downA11y: 'Widen the band' }
    case 'lucky':
      return { up: '', down: 'SPIN', upA11y: 'Not used in Lucky', downA11y: 'Spin the wheel' }
    case 'moonshot':
      return { up: 'LONG', down: 'SHORT', upA11y: 'Go long', downA11y: 'Go short' }
    case 'arcade':
      return { up: 'GO', down: '', upA11y: 'Play, or tap in the game', downA11y: 'Not used in Arcade' }
  }
}

const s = liveStyles(() =>
  StyleSheet.create({
    screen: { position: 'absolute', overflow: 'hidden', backgroundColor: L.screen },
    header: { height: 40, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    status: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
    statusDot: { width: 7, height: 7, borderRadius: 4 },
    statusText: { fontFamily: F.mono, fontSize: 11, letterSpacing: 1.2, color: L.dim, textTransform: 'uppercase', flexShrink: 1 },
    modeTag: { borderRadius: 4, borderWidth: 1.5, paddingHorizontal: 6, paddingVertical: 1 },
    modeTagText: { fontFamily: F.mono, fontSize: 9, letterSpacing: 1 },
  }),
)
