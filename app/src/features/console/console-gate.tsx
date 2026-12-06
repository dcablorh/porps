/**
 * Decides what wraps a /mode/* route: the console shell for playable modes, or the
 * full-screen loss-limit lock (spec §6 frame 16), which replaces the shell while locked.
 * Arcade stays open (skill games, no stake).
 */
import { router } from 'expo-router'
import { Platform, Text, View } from 'react-native'
import type { ReactNode } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLossLimit } from '../porps/data-access/loss-limit'
import { F, L, R } from '../porps/modes/tokens'
import { Display, PressButton } from '../porps/modes/ui'
import { LimitMeter } from '../porps/ui/porps-ui-limit'
import { ConsoleHost } from './console-host'
import type { ConsoleModeKey } from './console-modes'

/** Web preview of the console for screenshot checks (never set in the deployed web build). */
export const CONSOLE_PREVIEW = process.env.EXPO_PUBLIC_CONSOLE_PREVIEW === '1'
export const consoleOnThisPlatform = Platform.OS !== 'web' || CONSOLE_PREVIEW

export function ConsoleGate({ mode, children }: { mode: ConsoleModeKey; children: ReactNode }) {
  const limit = useLossLimit()
  if (limit.locked && mode !== 'arcade') return <LossLimitLock used={limit.usedPlay} limit={limit.limitPlay} unlocksAt={limit.unlocksAt} />
  return <ConsoleHost mode={mode}>{children}</ConsoleHost>
}

export function LossLimitLock({ used, limit, unlocksAt }: { used: number; limit: number; unlocksAt: number }) {
  const insets = useSafeAreaInsets()
  // eslint-disable-next-line react-hooks/purity -- wall-clock time is the point here; re-evaluated on each render
  const hrs = Math.max(0, Math.ceil((unlocksAt - Date.now()) / 3_600_000))
  return (
    <View style={{ flex: 1, backgroundColor: L.screen, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, justifyContent: 'space-between' }}>
      <View style={{ gap: 14 }}>
        <View style={{ alignSelf: 'flex-start', backgroundColor: L.red, borderRadius: R.full, paddingHorizontal: 12, paddingVertical: 4 }}>
          <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 0.7, color: '#ffffff' }}>DAILY LIMIT REACHED</Text>
        </View>
        <Display size={44}>{'THAT’S TODAY’S\nPLAY DONE.'}</Display>
        <LimitMeter used={used} limit={limit} locked />
        <Text style={{ fontFamily: F.body, fontSize: 12, lineHeight: 17, color: L.dim }}>
          {`Staked games unlock at 00:00 Accra (~${hrs}h). The arcade stays open.`}
        </Text>
      </View>
      <PressButton label="PLAY ARCADE" pill="FREE" onPress={() => router.replace('/mode/arcade')} />
    </View>
  )
}
