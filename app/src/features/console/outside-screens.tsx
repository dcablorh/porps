/** Tab-style screens outside the shell (spec §6): My Bets and Me/Settings. PLAY returns to the console. */
import { router } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useBalanceQuery } from '../account/data-access/use-balance-query'
import { useLossLimit } from '../solgo/data-access/loss-limit'
import { setLossLimit, updatePrefs, usePrefsState } from '../solgo/data-access/player-prefs'
import { RELAYER_URL } from '../solgo/data-access/relayer'
import { formatPlay } from '../solgo/data-access/play-units'
import { F, L } from '../solgo/modes/tokens'
import { Card, Pill, Segmented, Stage, Tag, TopBar } from '../solgo/modes/ui'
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
            <Text style={{ fontFamily: F.mono, fontSize: 16, color: L.text, marginTop: 2 }}>{account ? `${account.address.slice(0, 4)}…${account.address.slice(-4)}` : 'tap connect to start'}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Tag>BALANCE</Tag>
            <Text style={{ fontFamily: F.mono, fontSize: 16, color: L.text, marginTop: 2 }}>{balance.data != null ? `${formatPlay(balance.data)} PLAY` : '—'}</Text>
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
      {/* Pop Trade theme: Daylight (peach) or Night market (aubergine); the whole app re-draws on change. */}
      <Card style={{ marginTop: 12 }}>
        <Tag>Theme</Tag>
        <View style={{ marginTop: 8 }}>
          <Segmented
            dark={false}
            value={prefs.night ? 'night' : 'day'}
            onChange={(v) => updatePrefs({ night: v === 'night' })}
            items={[
              { key: 'day', label: 'DAYLIGHT' },
              { key: 'night', label: 'NIGHT' },
            ]}
          />
        </View>
      </Card>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: prefs.lowData }} onPress={() => updatePrefs({ lowData: !prefs.lowData })} style={{ marginTop: 12 }}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Tag>Low data</Tag>
            <Text style={{ fontFamily: F.body, fontSize: 14, color: L.dim, marginTop: 2 }}>A flat deck with no stickers or springs. Good on mobile data.</Text>
          </View>
          <View style={{ width: 56, height: 32, borderRadius: 16, borderWidth: 2, borderColor: L.line, backgroundColor: prefs.lowData ? L.brand : L.panel2, padding: 2, alignItems: prefs.lowData ? 'flex-end' : 'flex-start' }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: L.line, backgroundColor: prefs.lowData ? '#ffffff' : L.panel }} />
          </View>
        </Card>
      </Pressable>
      <View style={{ marginTop: 16, backgroundColor: L.panel2, borderRadius: 28, borderWidth: 2, borderColor: L.line, padding: 20 }}>
        <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: L.text }}>
          {`PLAY credits live on Solana devnet. They have no cash value and you must be 18+. ${RELAYER_URL ? 'Network fees are on us, and bets settle by themselves at expiry.' : 'Settle your bets from My bets after expiry.'}`}
        </Text>
      </View>
    </Stage>
  )
}
