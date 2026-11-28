/**
 * The Press Deck host (console-spec §1.2 composition): shell art, the screen rect with a
 * compact header, and the four deck keys. Mode screens render as children and register
 * their key behaviour through console-context.
 */
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { memo, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { isEnabled } from '../../config/features'
import { useBalanceQuery } from '../account/data-access/use-balance-query'
import { usePrefsState } from '../solgo/data-access/player-prefs'
import { C, F, R } from '../solgo/modes/tokens'
import { BalanceChip } from '../solgo/modes/ui'
import { useFeeBps, useOnChainPrice } from '../solgo/modes/use-mode-chain'
import { ComingSoonCard } from '../solgo/ui/solgo-ui-coming-soon'
import { consoleGeometry } from './console-geometry'
import { ConsoleProvider, rememberMode, useConsoleProviderState } from './console-context'
import { ConsoleMenu } from './console-menu'
import { CONSOLE_MODES, FEE_BUFFER_LAMPORTS, LUCKY_FIXED_STAKE, STAKE_ITEMS, type ConsoleModeKey } from './console-modes'
import { ConsoleShell } from './console-shell'
import { ConsoleThemeProvider, DEFAULT_CONSOLE_THEME } from './console-theme'
import { DetentDial } from './detent-dial'
import { PressBar } from './press-bar'
import { SwitchLever } from './switch-lever'

const ScreenBody = memo(function ScreenBody({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1 }}>{children}</View>
})

export function ConsoleHost({ mode, children }: { mode: ConsoleModeKey; children: ReactNode }) {
  const { width: W, height: H } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const g = useMemo(() => consoleGeometry(W, H, { top: insets.top, bottom: insets.bottom }), [W, H, insets.top, insets.bottom])
  const { slots, ctx } = useConsoleProviderState()
  const lowData = usePrefsState().prefs.lowData
  const balance = useBalanceQuery()
  const price = useOnChainPrice()
  const config = useFeeBps()
  const [menu, setMenu] = useState(false)

  const modeIndex = Math.max(0, CONSOLE_MODES.findIndex((m) => m.value === mode))
  const [preview, setPreview] = useState(modeIndex)
  useEffect(() => {
    setPreview(modeIndex)
    void rememberMode(mode)
  }, [modeIndex, mode])

  const enabled = isEnabled(mode)
  const locked = !!slots.locked?.on
  const offline = price.isError
  const paused = !!config.data?.paused
  const lamports = balance.data != null ? Number(balance.data) : null

  // StakeDial (spec §4.1): skip stakes above balance + fee buffer; Lucky = 25 chip only; Arcade off.
  const stakeAllowed = (i: number) => lamports === null || STAKE_ITEMS[i].value * 1_000_000 + FEE_BUFFER_LAMPORTS <= lamports
  const maxAllowed = STAKE_ITEMS.reduce((m, _, i) => (stakeAllowed(i) ? i : m), -1)
  const stakeValue = mode === 'lucky' ? LUCKY_FIXED_STAKE : ctx.stakes[mode]
  const stakeIndex = Math.max(0, STAKE_ITEMS.findIndex((s) => s.value === stakeValue))
  const stakeOff = mode === 'arcade' || !enabled

  const lever = slots.lever
  const press =
    !enabled
      ? { label: 'COMING SOON', disabled: true }
      : mode !== 'arcade' && !locked && paused
        ? { label: 'PAUSED', disabled: true }
        : mode !== 'arcade' && !locked && offline
          ? { label: 'WAITING FOR PRICES', disabled: true }
          : (slots.press ?? { label: CONSOLE_MODES[modeIndex].title, disabled: true })

  return (
    <ConsoleThemeProvider theme={DEFAULT_CONSOLE_THEME}>
      <View style={{ flex: 1, backgroundColor: C.duskViolet }} testID={`console-${mode}`}>
        <ConsoleShell g={g} lowData={lowData} stakeMaxAllowed={stakeOff || lamports === null ? undefined : maxAllowed} />

        <View style={[s.screen, { left: g.screen.x, top: g.screen.y, width: g.screen.w, height: g.screen.h, borderRadius: g.screen.r }]}>
          <View style={s.header}>
            <Text style={s.wordmark}>SOLGO</Text>
            {preview !== modeIndex ? (
              <View style={s.preview}>
                <Text style={s.previewText}>{`→ ${CONSOLE_MODES[preview].title}`}</Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ transform: [{ scale: 0.78 }], marginRight: -10 }}>
                <BalanceChip lamports={balance.data ?? null} />
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Menu: bets, ranks, settings" onPress={() => setMenu(true)} style={s.burger} testID="console-menu">
                <Text style={{ fontSize: 14, fontWeight: '900', color: C.inkBlack }}>☰</Text>
              </Pressable>
            </View>
          </View>
          <ConsoleProvider value={ctx}>
            <ScreenBody>
              {enabled ? (
                children
              ) : (
                <View style={{ padding: 14 }}>
                  <ComingSoonCard full title={CONSOLE_MODES[modeIndex].title} />
                </View>
              )}
            </ScreenBody>
          </ConsoleProvider>
        </View>

        <DetentDial
          testID="console-mode-dial"
          a11yLabel="Mode dial"
          face="mode"
          center={g.mode}
          items={CONSOLE_MODES}
          index={preview}
          lowData={lowData}
          onIndex={setPreview}
          onCommit={(i) => {
            const key = CONSOLE_MODES[i].value
            if (key !== mode) router.replace(`/mode/${key}`)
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
        />
        <DetentDial
          testID="console-stake-dial"
          a11yLabel="Stake dial"
          face="stake"
          center={g.stake}
          items={STAKE_ITEMS}
          index={stakeIndex}
          lowData={lowData}
          off={stakeOff}
          disabled={stakeOff || locked || mode === 'lucky'}
          isAllowed={stakeAllowed}
          onIndex={(i) => ctx.setStake(mode, STAKE_ITEMS[i].value)}
        />
        <PressBar rect={g.press} lowData={lowData} {...press} />

        <ConsoleMenu visible={menu} onClose={() => setMenu(false)} />
        <StatusBar style="dark" />
      </View>
    </ConsoleThemeProvider>
  )
}

const s = StyleSheet.create({
  screen: { position: 'absolute', overflow: 'hidden', backgroundColor: C.duskViolet },
  header: { height: 40, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  wordmark: { fontFamily: F.display, fontWeight: '900', fontSize: 20, color: C.hiVisYellow, letterSpacing: -0.5, textShadowColor: C.inkBlack, textShadowOffset: { width: 1.5, height: 1.5 }, textShadowRadius: 0 },
  burger: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: C.inkBlack, backgroundColor: C.boneWhite, alignItems: 'center', justifyContent: 'center' },
  preview: { backgroundColor: C.inkBlack, borderRadius: R.full, paddingHorizontal: 8, paddingVertical: 3 },
  previewText: { fontFamily: F.mono, fontSize: 10, fontWeight: '700', color: C.hiVisYellow, letterSpacing: 0.6 },
})
