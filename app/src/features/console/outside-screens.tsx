/** Tab-style screens outside the shell (spec §6): My Bets and Me/Settings. PLAY returns to the console. */
import { router } from 'expo-router'
import { Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useBalanceQuery } from '../account/data-access/use-balance-query'
import { useLossLimit } from '../porps/data-access/loss-limit'
import { setLossLimit, updatePrefs, usePrefsState } from '../porps/data-access/player-prefs'
import { RELAYER_URL } from '../porps/data-access/relayer'
import { formatPlay } from '../porps/data-access/play-units'
import { F, L } from '../porps/modes/tokens'
import { Card, Display, Pill, Segmented, Stage, Tag, TopBar } from '../porps/modes/ui'
import { PorpsPositions } from '../porps/porps-positions'
import { PlaySettingsCard } from '../porps/ui/porps-ui-limit'
import { Toggle as SharedToggle } from '../porps/ui/porps-ui-onboarding'
import { reportWalletError } from '../porps/data-access/wallet-errors'
import { SessionCard } from '../session/session-ui'
import { UpdateSettingsRow } from '../update/update-ui'
import { connectWithTimeout } from '../porps/data-access/wallet-request'

const backToPlay = () => (router.canGoBack() ? router.back() : router.replace('/'))

export function BetsScreen() {
  return (
    <Stage>
      <TopBar title="MY BETS" onBack={backToPlay} />
      <View style={{ alignItems: 'center' }}>
        <PorpsPositions />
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
      <TopBar title="YOU" onBack={backToPlay} />

      {/* Wallet: who you are and the one account action. */}
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <View>
            <Tag>{account ? 'Wallet connected' : 'No wallet'}</Tag>
            <Text style={{ fontFamily: F.ui, fontSize: 15, color: L.text, marginTop: 3 }}>
              {account ? `${account.address.slice(0, 4)}…${account.address.slice(-4)}` : 'tap connect to start'}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Tag>Balance</Tag>
            <Display size={22} style={{ marginTop: 2 }}>
              {balance.data != null ? formatPlay(balance.data) : '—'}
            </Display>
          </View>
        </View>
        <View style={{ marginTop: 14 }}>
          <Pill
            label={account ? 'Disconnect wallet' : 'Connect wallet'}
            onPress={() =>
              void (account ? disconnect() : connectWithTimeout(() => connect())).catch((e) =>
                reportWalletError(e, account ? 'disconnect' : 'connect'),
              )
            }
          />
        </View>
      </Card>

      {/* PLAY: the limit, haptics, sound and data are one decision group now (they were three scattered cards). */}
      <GroupLabel>Play</GroupLabel>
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
      <Card style={{ marginTop: 10, paddingVertical: 4 }}>
        <SharedToggle
          label="Sound effects"
          sub="Key clicks, wheel ticks and the win chime"
          value={prefs.sounds}
          onPress={() => updatePrefs({ sounds: !prefs.sounds })}
        />
        <View style={{ height: 1, backgroundColor: L.line }} />
        <SharedToggle
          label="Low data"
          sub="A flat deck with no textures or springs"
          value={prefs.lowData}
          onPress={() => updatePrefs({ lowData: !prefs.lowData })}
        />
      </Card>

      {/* APP: the session that signs for you, the build you are on, and the shell finish. */}
      <GroupLabel>App</GroupLabel>
      <SessionCard />
      <UpdateSettingsRow />
      <Card style={{ marginTop: 10 }}>
        <Tag>Shell finish</Tag>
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

      <View style={{ marginTop: 18, backgroundColor: L.panel2, borderRadius: 22, padding: 16 }}>
        <Text style={{ fontFamily: F.body, fontSize: 12, lineHeight: 18, color: L.dim }}>
          {`PLAY credits live on Solana devnet. They have no cash value and you must be 18+. ${RELAYER_URL ? 'Network fees are on us, and bets settle by themselves at expiry.' : 'Settle your bets from My bets after expiry.'}`}
        </Text>
      </View>
    </Stage>
  )
}

/** Group heading used by the You screen — the only thing separating its three sections. */
function GroupLabel({ children }: { children: string }) {
  return (
    <Text
      style={{
        fontFamily: F.mono,
        fontSize: 10,
        letterSpacing: 1,
        textTransform: 'uppercase',
        color: L.dim,
        marginTop: 20,
        marginBottom: 8,
      }}
    >
      {children}
    </Text>
  )
}

/* Switch rows come from porps-ui-onboarding (SharedToggle) — there used to be a second implementation here, which
   drifted away from the onboarding one. */
