/** Tab-style screens outside the shell (spec §6): My Bets and Me/Settings. PLAY returns to the console. */
import { router } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useBalanceQuery } from '../account/data-access/use-balance-query'
import { useLossLimit } from '../solgo/data-access/loss-limit'
import { setLossLimit, updatePrefs, usePrefsState } from '../solgo/data-access/player-prefs'
import { RELAYER_URL } from '../solgo/data-access/relayer'
import { formatPlay } from '../solgo/data-access/play-units'
import { C, F } from '../solgo/modes/tokens'
import { Card, Pill, Stage, Tag, TopBar } from '../solgo/modes/ui'
import { SolgoPositions } from '../solgo/solgo-positions'
import { PlaySettingsCard } from '../solgo/ui/solgo-ui-limit'
import { reportWalletError } from '../solgo/data-access/wallet-errors'
import { SessionCard } from '../session/session-ui'
import { UpdateSettingsRow } from '../update/update-ui'
import { connectWithTimeout } from '../solgo/data-access/wallet-request'

const backToPlay = () => (router.canGoBack() ? router.back() : router.replace('/'))

export function BetsScreen() {
  return (
    <Stage>
      <TopBar title="MY BETS" onBack={backToPlay} />
      <View style={{ alignItems: 'center' }}>
        <SolgoPositions />
      </View>
    </Stage>
  )
}

export function SettingsScreen() {
  const { account, connect, disconnect } = useMobileWallet()
  const balance = useBalanceQuery(account?.address)
  const limit = useLossLimit()
  const prefs = usePrefsState().prefs
  return (
    <Stage>
      <TopBar title="ME" onBack={backToPlay} />
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <View>
            <Tag>{account ? 'WALLET CONNECTED' : 'NO WALLET'}</Tag>
            <Text style={{ fontWeight: '700', fontSize: 16, color: C.inkBlack }}>{account ? `${account.address.slice(0, 4)}…${account.address.slice(-4)}` : 'tap connect to start'}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Tag>BALANCE</Tag>
            <Text style={{ fontWeight: '700', fontSize: 16, color: C.inkBlack }}>{balance.data != null ? `${formatPlay(balance.data)} PLAY` : '—'}</Text>
          </View>
        </View>
        <View style={{ marginTop: 12 }}>
          <Pill label={account ? 'DISCONNECT WALLET' : 'CONNECT WALLET'} onPress={() => void (account ? disconnect() : connectWithTimeout(() => connect())).catch((e) => reportWalletError(e, account ? 'disconnect' : 'connect'))} />
        </View>
      </Card>
      <SessionCard />
      <UpdateSettingsRow />
      <View style={{ alignItems: 'center' }}>
        <PlaySettingsCard
          used={limit.usedPlay}
          limit={limit.limitPlay}
          locked={limit.locked}
          pendingRaise={limit.pendingRaise}
          haptics={prefs.haptics}
          onLimit={setLossLimit}
          onHaptics={(v) => updatePrefs({ haptics: v })}
        />
      </View>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: prefs.lowData }} onPress={() => updatePrefs({ lowData: !prefs.lowData })} style={{ marginTop: 12 }}>
        <Card>
          <Tag>{`LOW DATA · ${prefs.lowData ? 'ON' : 'OFF'}`}</Tag>
          <Text style={{ fontFamily: F.mono, fontSize: 11, color: C.inkBlack, marginTop: 4 }}>FLAT DECK: NO TEXTURES, NO SPRINGS</Text>
        </Card>
      </Pressable>
      <View style={{ marginTop: 16, backgroundColor: '#000', borderRadius: 6, padding: 16 }}>
        <Text style={{ fontFamily: F.mono, fontSize: 12, lineHeight: 16, color: C.boneWhite }}>
          {`PLAY CREDITS ON SOLANA DEVNET · NO CASH VALUE · 18+. ${RELAYER_URL ? 'NETWORK FEES SPONSORED · BETS SETTLE AUTOMATICALLY AT EXPIRY.' : 'SETTLE YOUR BETS FROM MY BETS AFTER EXPIRY.'}`}
        </Text>
      </View>
    </Stage>
  )
}
