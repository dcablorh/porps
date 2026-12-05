import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Modal, Platform, Pressable, Text, ToastAndroid, View } from 'react-native'
import { reportWalletError } from '../solgo/data-access/wallet-errors'
import { F, L } from '../solgo/modes/tokens'
import { Pill, Tag } from '../solgo/modes/ui'
import { DEFAULT_SESSION_BUDGET_SOL, lamportsToSol, SESSION_BUDGETS_SOL, solToLamports } from './session-core'
import { useSessionActions, useSessionLifecycle } from './session-actions'
import { useSession } from './session-store'

const mono = { fontFamily: F.mono, letterSpacing: 0.4 }
const body = { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: L.text }
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

function toast(text: string) {
  if (Platform.OS === 'android') ToastAndroid.show(text, ToastAndroid.LONG)
  else console.log('[session]', text)
}

function useSessionBalance() {
  const { client } = useMobileWallet()
  const s = useSession()
  const addr = s.record?.address
  return useQuery({
    queryKey: ['session-balance', addr],
    enabled: !!addr,
    refetchInterval: 5_000,
    queryFn: async () => (await client.rpc.getBalance(addr!, { commitment: 'confirmed' }).send()).value,
  })
}

/** End flow shared by the pill and Settings: warn about open rounds, then sweep. */
function useEndSession() {
  const { end, openRounds } = useSessionActions()
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      const r = await end()
      toast(
        r.openRounds > 0
          ? `Session ending. ${r.openRounds} open round(s) will settle into the session key; the app sweeps them to your wallet automatically while it is open.`
          : r.signature
            ? 'Session ended. Balance swept back to your wallet.'
            : 'Session ended.',
      )
    } catch (e) {
      reportWalletError(e, 'end session')
    } finally {
      setBusy(false)
    }
  }
  const confirm = async () => {
    let open = 0
    try {
      open = await openRounds()
    } catch {}
    Alert.alert(
      'End session?',
      open > 0
        ? `You have ${open} open round(s). They still settle after you end; their payouts are swept back automatically while SOLGO is open. Everything else returns to your wallet now (no wallet prompt).`
        : 'The remaining session balance returns to your wallet now. No wallet prompt.',
      [
        { text: 'Keep playing', style: 'cancel' },
        { text: 'End session', style: 'destructive', onPress: () => void run() },
      ],
    )
  }
  return { confirm, busy }
}

/** Header pill: "SESSION · 0.21 SOL · END", "RESUME SESSION", or "ENDING…". */
export function SessionPill({ onHold }: { onHold?: (x: number, y: number) => void } = {}) {
  const s = useSession()
  const bal = useSessionBalance()
  const { resume } = useSessionActions()
  const { confirm, busy } = useEndSession()
  if (s.status === 'none') return null
  const label =
    s.status === 'active'
      ? `SESSION · ${bal.data != null ? lamportsToSol(bal.data).toFixed(2) : '…'} SOL · END`
      : s.status === 'suspended'
        ? 'RESUME SESSION'
        : 'ENDING…'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy || s.status === 'ending'}
      onPress={() => (s.status === 'suspended' ? void resume() : void confirm())}
      onLongPress={onHold ? (e) => onHold(e.nativeEvent.pageX, e.nativeEvent.pageY) : undefined}
      hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
      style={{ backgroundColor: s.status === 'active' ? L.green : L.yellow, borderRadius: 100, paddingHorizontal: 9, paddingVertical: 2, borderWidth: 2, borderColor: L.line }}
    >
      <Text style={[mono, { fontSize: 10, color: L.ink }]}>{busy ? 'ENDING…' : label}</Text>
    </Pressable>
  )
}

function BudgetPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
      {SESSION_BUDGETS_SOL.map((b) => (
        <Pressable
          key={b}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === b }}
          onPress={() => onChange(b)}
          style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 100, borderWidth: 2, borderColor: L.line, backgroundColor: value === b ? L.yellow : L.panel }}
        >
          <Text style={[mono, { fontSize: 15, color: value === b ? L.ink : L.text }]}>{`${b}`}</Text>
          <Text style={[mono, { fontSize: 9, color: value === b ? L.ink : L.dim }]}>SOL</Text>
        </Pressable>
      ))}
    </View>
  )
}

function StartSession({ onDone }: { onDone?: () => void }) {
  const { account } = useMobileWallet()
  const s = useSession()
  const { start } = useSessionActions()
  const [budget, setBudget] = useState<number>(DEFAULT_SESSION_BUDGET_SOL)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      await start(solToLamports(budget))
      toast(`Session started with ${budget} SOL. Trade away: no more wallet prompts until you end it.`)
      onDone?.()
    } catch (e) {
      reportWalletError(e, 'start session')
    } finally {
      setBusy(false)
    }
  }
  return (
    <View>
      <Tag>START A SESSION</Tag>
      <Text style={[body, { marginTop: 4 }]}>
        Approve once, then trade without a wallet popup on every bet. Pick a budget: it moves to a session key on this phone and comes back when you end the session.
      </Text>
      <BudgetPicker value={budget} onChange={setBudget} />
      {s.storage === 'memory' ? (
        <Text style={[mono, { fontSize: 10, color: L.red, marginTop: 8 }]}>
          SECURE STORAGE UNAVAILABLE: THE SESSION KEY LIVES IN MEMORY ONLY. END THE SESSION BEFORE CLOSING THE APP OR ITS BALANCE IS LOST.
        </Text>
      ) : null}
      <View style={{ marginTop: 12 }}>
        {busy ? <ActivityIndicator color={L.text} /> : <Pill label={account ? `START SESSION · ${budget} SOL` : 'CONNECT + START SESSION'} onPress={() => void go()} />}
      </View>
      <Text style={[mono, { fontSize: 9, color: 'rgba(26,26,26,0.6)', marginTop: 6 }]}>+0.01 SOL BUFFER FOR ACCOUNT RENT, RETURNED ON END · DEVNET</Text>
    </View>
  )
}

/** Settings card: start / resume / end, with both addresses. */
export function SessionCard() {
  const { account } = useMobileWallet()
  const s = useSession()
  const bal = useSessionBalance()
  const { resume } = useSessionActions()
  const { confirm, busy } = useEndSession()
  return (
    <View style={{ backgroundColor: L.panel, borderRadius: 28, borderWidth: 2, borderColor: L.line, padding: 20, marginTop: 12 }}>
      {s.status === 'none' ? (
        <StartSession />
      ) : (
        <View>
          <Tag>{s.status === 'active' ? 'SESSION ACTIVE' : s.status === 'suspended' ? 'SESSION PAUSED' : 'SESSION ENDING'}</Tag>
          <Text style={[mono, { fontSize: 12, color: L.text, marginTop: 4 }]}>
            {`KEY ${short(s.record!.address)} · ${bal.data != null ? lamportsToSol(bal.data).toFixed(4) : '…'} SOL`}
          </Text>
          <Text style={[mono, { fontSize: 10, color: 'rgba(26,26,26,0.6)', marginTop: 2 }]}>
            {`RETURNS TO ${short(s.record!.owner)}${account && account.address !== s.record!.owner ? ' (NOT THE CONNECTED WALLET)' : ''}`}
          </Text>
          {s.status === 'ending' ? (
            <Text style={[body, { marginTop: 6 }]}>Waiting for open rounds to settle; their payouts are swept to your wallet automatically.</Text>
          ) : null}
          {s.storage === 'memory' ? <Text style={[mono, { fontSize: 10, color: L.red, marginTop: 6 }]}>KEY IN MEMORY ONLY: END BEFORE CLOSING THE APP.</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            {s.status === 'suspended' ? <Pill small label="RESUME SESSION" onPress={() => void resume()} /> : null}
            {s.status !== 'ending' ? <Pill small label={busy ? 'ENDING…' : 'END SESSION'} disabled={busy} onPress={() => void confirm()} /> : null}
          </View>
        </View>
      )}
    </View>
  )
}

/**
 * Mounted once under MobileWalletProvider: loads the stored session, keeps sweeping while ending,
 * and offers "Start session" (the default) right after a wallet connects, or "Resume" on launch.
 */
export function SessionLayer() {
  useSessionLifecycle()
  const { account } = useMobileWallet()
  const s = useSession()
  const { resume } = useSessionActions()
  const { confirm } = useEndSession()
  const [open, setOpen] = useState(false)
  const offered = useRef<string | null>(null)
  // Preview builds only (web): the screenshot script opens the sheet without a wallet.
  useEffect(() => {
    if (Platform.OS !== 'web' || process.env.EXPO_PUBLIC_CONSOLE_PREVIEW !== '1') return
    ;(globalThis as unknown as { __solgoStartSheet?: () => void }).__solgoStartSheet = () => setOpen(true)
  }, [])
  useEffect(() => {
    if (!s.loaded || !account) return
    const key = `${account.address}:${s.status}`
    if ((s.status === 'none' || s.status === 'suspended') && offered.current !== key) {
      offered.current = key
      setOpen(true)
    }
  }, [s.loaded, s.status, account])
  // Hidden while a session is live, without an effect; reopening later sets `open` again.
  if (!open || s.status === 'active' || s.status === 'ending') return null
  return (
    <Modal transparent animationType="slide" visible onRequestClose={() => setOpen(false)}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(28,28,28,0.55)' }}>
        <View style={{ backgroundColor: L.panel, borderTopLeftRadius: 40, borderTopRightRadius: 40, borderWidth: 2, borderBottomWidth: 0, borderColor: L.line, padding: 24, paddingBottom: 36 }}>
          {s.status === 'suspended' ? (
            <View>
              <Tag>SESSION FOUND</Tag>
              <Text style={[body, { marginTop: 4 }]}>
                {`Your last session key ${short(s.record!.address)} is still on this phone. Resume trading with it, or end it and sweep its balance back.`}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Pill label="RESUME SESSION" onPress={() => void resume().then(() => setOpen(false))} />
                <Pill
                  label="END"
                  onPress={() => {
                    setOpen(false)
                    void confirm()
                  }}
                />
              </View>
            </View>
          ) : (
            <StartSession onDone={() => setOpen(false)} />
          )}
          <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={{ marginTop: 14, alignItems: 'center' }}>
            <Text style={[mono, { fontSize: 11, color: L.dim }]}>NOT NOW · APPROVE EACH BET IN THE WALLET</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}
