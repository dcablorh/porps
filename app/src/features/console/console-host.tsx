/**
 * The TickBox host (console-spec §1.2 composition): body art, the screen rect with a compact
 * header, knobs, lever and keys. Mode screens render as children and register their key
 * behaviour through console-context. The whole device sits in `deviceRoot`, which carries the
 * win shake and loss wobble (spec §8 rows 15–16).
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
import { updatePrefs, usePrefsState } from '../solgo/data-access/player-prefs'
import { hDetent, hLight, hMedium, hSelect, hToggle } from '../solgo/modes/haptic'
import { LAMPORTS_PER_PLAY } from '../solgo/modes/units'
import { preloadSfx, sfx } from '../solgo/modes/sfx'
import { F, L, R } from '../solgo/modes/tokens'
import { BalanceChip } from '../solgo/modes/ui'
import { SessionPill } from '../session/session-ui'
import { UpdateBanner } from '../update/update-ui'
import { useFeeBps, useOnChainPrice } from '../solgo/modes/use-mode-chain'
import { ComingSoonCard } from '../solgo/ui/solgo-ui-coming-soon'
import { ConsoleProvider, rememberMode, useConsoleProviderState } from './console-context'
import { onResultFx } from './console-fx'
import { consoleGeometry } from './console-geometry'
import { CoachTour, ControlTip, DeckCaptions, HelpSheet, HintStrip, useTourSeen, type TipState } from './console-guide'
import { CONTROL_TIPS, TOUR_STEPS, defaultHint, disabledReason, type ControlId } from './console-help'
import { ConsoleMenu } from './console-menu'
import { CONSOLE_MODES, FEE_BUFFER_LAMPORTS, LUCKY_FIXED_STAKE, STAKE_ITEMS, type ConsoleModeKey } from './console-modes'
import { ConsoleShell } from './console-shell'
import { ConsoleThemeProvider, currentConsoleTheme, P } from './console-theme'
import { DetentDial } from './detent-dial'
import { PressKey, RoundKey } from './keys'
import { useReduceMotion } from './motion'
import { SwitchLever } from './switch-lever'
import { TiltProvider, useDeviceTilt } from './tilt'
import { TILT_DEG, TILT_PARALLAX_DP } from './tilt-math'
import { liveStyles } from '../theme/pop-theme'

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
  const tipTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const showTip = (id: ControlId, x: number, y: number) => {
    hDetent()
    setTip({ text: CONTROL_TIPS[id], x, y })
    if (tipTimer.current) clearTimeout(tipTimer.current)
    tipTimer.current = setTimeout(() => setTip(null), 3600)
  }
  const [help, setHelp] = useState(false)
  const [tourSeen, setTourSeen] = useTourSeen()
  const [tourStep, setTourStep] = useState<number | null>(null)
  useEffect(() => {
    if (tourSeen === false && tourStep === null) setTourStep(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourSeen])
  const endTour = () => {
    setTourStep(null)
    setTourSeen(true)
  }

  const modeIndex = Math.max(0, CONSOLE_MODES.findIndex((m) => m.value === mode))
  const [preview, setPreview] = useState(modeIndex)
  const [seenIndex, setSeenIndex] = useState(modeIndex)
  if (seenIndex !== modeIndex) {
    setSeenIndex(modeIndex)
    setPreview(modeIndex)
  }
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

  return (
    <ConsoleThemeProvider theme={currentConsoleTheme()}>
      <View style={{ flex: 1, backgroundColor: P.stage, overflow: 'hidden' }} testID={`console-${mode}`} onTouchStart={() => tip && setTip(null)}>
        <TiltProvider tilt={tilt}>
        <Animated.View style={[StyleSheet.absoluteFill, tiltStyle]} {...touchProps}>
        <Animated.View style={[StyleSheet.absoluteFill, fx.style]}>
          <ConsoleShell g={g} lowData={lowData} />
          <DeckCaptions g={g} />

          <View style={[s.screen, { left: g.screen.x, top: g.screen.y, width: g.screen.w, height: g.screen.h, borderRadius: g.screen.r }]}>
            <Animated.View style={[{ flex: 1 }, parallax]}>
            <View style={s.header}>
              {preview !== modeIndex ? (
                <View style={s.preview}>
                  <Text style={s.previewText}>{`→ ${CONSOLE_MODES[preview].title}`}</Text>
                </View>
              ) : (
                <View style={s.status}>
                  <View style={[s.statusDot, { backgroundColor: offline || paused ? L.red : L.green }]} />
                  <Text style={s.statusText}>{offline ? 'Prices paused' : paused ? 'Game paused' : 'Solana devnet'}</Text>
                </View>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <SessionPill onHold={(x, y) => showTip('session', x, y)} />
                {/* Staked modes vs the funds-free Arcade, told apart at a glance (the status strip already says devnet). */}
                {session.status === 'none' ? (
                  <View style={[s.modeTag, mode === 'arcade' ? { backgroundColor: L.mint } : { backgroundColor: L.yellow }]}>
                    <Text style={[s.modeTagText, { color: L.ink }]}>{mode === 'arcade' ? 'JUST FOR FUN' : 'STAKED'}</Text>
                  </View>
                ) : null}
                <View style={{ transform: [{ scale: 0.82 }], marginRight: -6 }}>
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
            <HintStrip text={hint.text} warn={hint.warn} stake={stakeLine} onHelp={() => setHelp(true)} />
            </Animated.View>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(26,26,26,0.25)', opacity: fx.veil }]} />
          </View>

          <DetentDial
            testID="console-mode-dial"
            a11yLabel="Mode knob"
            kind="mode"
            center={g.mode}
            items={CONSOLE_MODES}
            index={preview}
            lowData={lowData}
            onIndex={setPreview}
            onHold={tipAt('mode', g.mode.cx, g.mode.cy - 56)}
            onCommit={(i) => {
              const key = CONSOLE_MODES[i].value
              if (key !== mode) {
                hLight()
                sfx('mode-switch-whoosh')
                router.replace(`/mode/${key}`)
              }
            }}
          />
          <SwitchLever
            g={g.lever}
            lowData={lowData}
            momentary={lever?.kind === 'momentary'}
            value={lever?.kind === 'latched' ? lever.value : 'neutral'}
            disabled={!lever || locked || !enabled}
            onChange={(p) => (lever?.kind === 'latched' ? lever.onChange(p) : undefined)}
            onFire={(p) => (lever?.kind === 'momentary' ? lever.onFire(p) : undefined)}
            onHold={tipAt('lever', g.lever.cx, g.lever.slotY - 4)}
          />
          <DetentDial
            testID="console-stake-dial"
            a11yLabel="Stake knob"
            kind="stake"
            center={g.stake}
            items={STAKE_ITEMS}
            index={stakeIndex}
            lowData={lowData}
            off={stakeOff}
            disabled={stakeOff || locked || mode === 'lucky'}
            isAllowed={stakeAllowed}
            onIndex={(i) => ctx.setStake(mode, STAKE_ITEMS[i].value)}
            onHold={tipAt('stake', g.stake.cx, g.stake.cy - 56)}
          />

          <RoundKey testID="console-menu" k={g.menuKey} tone="menu" glyph="☰" lowData={lowData} a11y="Menu: wallet, bets, ranks, settings" onPress={() => setMenu(true)} onLongPress={tipAt('menu', g.menuKey.cx, g.menuKey.cy - g.menuKey.r)} />
          <PressKey testID="console-press" rect={g.press} lowData={lowData} a11y={press.a11y ?? (press.pill ? `${press.label}, ${press.pill}` : press.label)} {...press} onLongPress={tipAt('press', g.press.x + g.press.w / 2, g.press.y)} />
          <RoundKey
            testID="console-sound"
            k={g.soundKey}
            tone="sound"
            glyph="♪"
            dim={!prefs.sounds}
            lowData={lowData}
            a11y={`Sound effects ${prefs.sounds ? 'on' : 'off'}. Tap to toggle`}
            onPress={() => {
              hToggle(!prefs.sounds)
              updatePrefs({ sounds: !prefs.sounds })
              // Turning sound on: a short marimba confirm once the players have loaded (off → silent, the key blip already played).
              if (!prefs.sounds) setTimeout(() => sfx('boot-chime'), 350)
            }}
            onLongPress={tipAt('sound', g.soundKey.cx, g.soundKey.cy - g.soundKey.r)}
          />
        </Animated.View>
        </Animated.View>
        </TiltProvider>
        <ControlTip tip={tip} W={g.W} H={g.H} />
        {tourStep !== null ? (
          <CoachTour g={g} step={tourStep} onSkip={endTour} onNext={() => (tourStep + 1 >= TOUR_STEPS.length ? endTour() : setTourStep(tourStep + 1))} />
        ) : null}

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
        <StatusBar style="dark" />
      </View>
    </ConsoleThemeProvider>
  )
}

const s = liveStyles(() =>
  StyleSheet.create({
  screen: { position: 'absolute', overflow: 'hidden', backgroundColor: L.screen, borderWidth: 2, borderColor: L.line },
  header: { height: 42, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: L.line },
  statusText: { fontFamily: F.mono, fontSize: 11, letterSpacing: 0.6, color: L.dim, textTransform: 'uppercase' },
  modeTag: { borderRadius: R.full, borderWidth: 2, borderColor: L.line, paddingHorizontal: 9, paddingVertical: 2 },
  modeTagText: { fontFamily: F.mono, fontSize: 10, letterSpacing: 0.6 },
  preview: { backgroundColor: L.brand, borderRadius: R.full, borderWidth: 2, borderColor: L.line, paddingHorizontal: 10, paddingVertical: 3 },
  previewText: { fontFamily: F.mono, fontSize: 11, color: L.onBrand, letterSpacing: 0.6 },
}))
