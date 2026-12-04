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
      {/* Device shell finish: frosted orange or smoked clear; the whole app re-draws on change. */}
      <Card style={{ marginTop: 12 }}>
        <Tag>Shell</Tag>
        <View style={{ marginTop: 8 }}>
          <Segmented
            dark={false}
            value={prefs.shell === 'smoked' ? 'smoked' : 'orange'}
            onChange={(v) => updatePrefs({ shell: v })}
            items={[
              { key: 'orange', label: 'ORANGE' },
              { key: 'smoked', label: 'SMOKED' },
            ]}
          />
        </View>
      </Card>
      <Toggle label="Sound effects" sub="Key clicks, wheel ticks and the win chime." value={prefs.sounds} onPress={() => updatePrefs({ sounds: !prefs.sounds })} />
      <Toggle label="Low data" sub="A flat deck with no textures or springs. Good on mobile data." value={prefs.lowData} onPress={() => updatePrefs({ lowData: !prefs.lowData })} />
      <View style={{ marginTop: 16, backgroundColor: L.panel2, borderRadius: 28, borderWidth: 2, borderColor: L.line, padding: 20 }}>
        <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: L.text }}>
          {`PLAY credits live on Solana devnet. They have no cash value and you must be 18+. ${RELAYER_URL ? 'Network fees are on us, and bets settle by themselves at expiry.' : 'Settle your bets from My bets after expiry.'}`}
        </Text>
      </View>
    </Stage>
  )
}

/** One settings row with a switch on the right. */
function Toggle({ label, sub, value, onPress }: { label: string; sub: string; value: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} onPress={onPress} style={{ marginTop: 12 }}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Tag>{label}</Tag>
          <Text style={{ fontFamily: F.body, fontSize: 14, color: L.dim, marginTop: 2 }}>{sub}</Text>
        </View>
        <View style={{ width: 52, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: value ? L.brand : L.line, backgroundColor: value ? L.brand : L.panel2, padding: 3, alignItems: value ? 'flex-end' : 'flex-start' }}>
          <View style={{ width: 21, height: 21, borderRadius: 11, backgroundColor: value ? L.onBrand : L.dim }} />
        </View>
      </Card>
    </Pressable>
  )
}
