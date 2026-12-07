/**
 * State gallery for screenshot checks: renders one hard-to-reach state at a time (?s=name), e.g. the wallet and
 * transaction sheets that only appear on errors. Preview builds only (EXPO_PUBLIC_CONSOLE_PREVIEW=1); every other
 * build redirects home, so players never see it.
 */
import { Redirect, useLocalSearchParams } from 'expo-router'
import type { ReactNode } from 'react'
import { Animated, ScrollView, Text, View } from 'react-native'
import { CONSOLE_PREVIEW, LossLimitLock } from '../features/console/console-gate'
import { ConsoleMenu } from '../features/console/console-menu'
import { ResultScreen } from '../features/console/console-screens'
import { L } from '../features/porps/modes/tokens'
import { POP_FONT } from '../features/theme/pop-theme'
import { ComingSoonCard } from '../features/porps/ui/porps-ui-coming-soon'
import { LimitMeter } from '../features/porps/ui/porps-ui-limit'
import { InkingBeat, LiveProjection } from '../features/porps/ui/porps-ui-motion'
import { Banner, EmptyBets, Skeleton, TxFailedSheet, WalletRejectedSheet } from '../features/porps/ui/porps-ui-states'
import { PorpsWebHome } from '../features/porps/web/porps-web-home'

const noop = () => undefined
const still = new Animated.Value(1)

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: L.screen }} contentContainerStyle={{ padding: 20, gap: 14 }}>
      <Text style={{ fontFamily: POP_FONT.label, fontSize: 10, letterSpacing: 0.9, color: L.dim, textTransform: 'uppercase' }}>{title}</Text>
      {children}
    </ScrollView>
  )
}

const STATES: Record<string, () => ReactNode> = {
  'result-win': () => <ResultScreen result={{ won: true, net: '+45 PLAY', streak: 1 }} anim={still} onDismiss={noop} />,
  'result-loss': () => <ResultScreen result={{ won: false, net: '−50 PLAY', streak: 0 }} anim={still} onDismiss={noop} />,
  // the desktop-web landing (normally only on non-preview web builds)
  landing: () => <PorpsWebHome />,
  'sheet-menu': () => <ConsoleMenu visible onClose={noop} />,
  'sheet-wallet': () => <WalletRejectedSheet visible onRetry={noop} onClose={noop} />,
  'sheet-tx-failed': () => (
    <TxFailedSheet
      visible
      title="Not enough devnet SOL"
      detail="Your wallet needs a little SOL for the stake. Top up from the faucet, then call again."
      raw="Transaction simulation failed: Error processing Instruction 0: custom program error: 0x1"
      needsFunds
      onRetry={noop}
      onClose={noop}
    />
  ),
  banners: () => (
    <Page title="BANNERS · LOADING · EMPTY">
      <Banner tone="warn" text="Offline · prices paused" action="RETRY" onAction={noop} />
      <Banner tone="ink" text="New calls paused by the house · open calls still settle" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-10 w-2/3" />
      <EmptyBets onCta={noop} />
      <ComingSoonCard full title="Phoenix perps" />
    </Page>
  ),
  'round-live': () => (
    <Page title="ROUND · LIVE PROJECTION">
      <LiveProjection winning amount="+45 PLAY" cushion="▲ 0.12 CUSHION" secondsLeft={42} />
      <LiveProjection winning={false} amount="−50 PLAY" cushion="▼ 0.08 SHORT" secondsLeft={17} />
    </Page>
  ),
  'round-settling': () => (
    <Page title="ROUND · SETTLING">
      <InkingBeat
        slow={false}
        plates={[
          { label: 'PYTH PRICE 70.84', done: true, color: 'yellow' },
          { label: 'PROGRAM CHECK', done: true, color: 'magenta' },
          { label: 'CREDITS TO WALLET', done: false, color: 'ink' },
        ]}
      />
      <InkingBeat slow plates={[{ label: 'PYTH PRICE', done: false, color: 'yellow' }, { label: 'PROGRAM CHECK', done: false, color: 'magenta' }, { label: 'CREDITS TO WALLET', done: false, color: 'ink' }]} />
    </Page>
  ),
  'limit-meter': () => (
    <Page title="DAILY LIMIT METER">
      <LimitMeter used={250} limit={1000} locked={false} />
      <LimitMeter used={820} limit={1000} locked={false} />
      <LimitMeter used={1000} limit={1000} locked />
    </Page>
  ),
  'limit-lock': () => <LossLimitLock used={1000} limit={1000} unlocksAt={Date.now() + 5 * 3_600_000} />,
}

export default function StatesGallery() {
  const { s } = useLocalSearchParams<{ s?: string }>()
  if (!CONSOLE_PREVIEW) return <Redirect href="/" />
  const render = s ? STATES[s] : undefined
  if (!render)
    return (
      <Page title="STATES">
        {Object.keys(STATES).map((k) => (
          <Text key={k} style={{ fontFamily: POP_FONT.body, color: L.text }}>{`/states?s=${k}`}</Text>
        ))}
      </Page>
    )
  return <View style={{ flex: 1, backgroundColor: L.screen }}>{render()}</View>
}
