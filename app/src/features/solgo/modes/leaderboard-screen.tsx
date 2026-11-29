import { useState } from 'react'
import { Text, View } from 'react-native'
import { usePlayerAddresses } from '../../session/use-player-wallet'
import { GHANA_SEASON_START, useLeaderboard, type LeaderEntry } from '../data-access/use-leaderboard'
import { C, F, R } from './tokens'
import { Display, GhsNotice, Pill, Plate, Stage, Tag, TopBar } from './ui'
import { formatGhs, formatPlay } from './units'

const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`
const mono = { fontFamily: F.mono, fontSize: 11, fontWeight: '700' as const, letterSpacing: 0.9 }

function Row({ e, me }: { e: LeaderEntry; me: boolean }) {
  const pct = e.rounds ? Math.round((e.wins / e.rounds) * 100) : 0
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(26,26,26,0.25)', gap: 12, backgroundColor: me ? 'rgba(244,237,54,0.35)' : undefined }}>
      <Display size={24} style={{ width: 34 }}>{String(e.rank)}</Display>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.mono, fontWeight: '800', fontSize: 15, color: C.inkBlack }}>{me ? `YOU · ${short(e.wallet)}` : short(e.wallet)}</Text>
        <Text style={[mono, { color: 'rgba(26,26,26,0.6)' }]}>{`${e.rounds} ROUND${e.rounds === 1 ? '' : 'S'} · ${pct}% WON`}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Display size={20} color={e.netLamports < 0n ? C.magentaPunch : C.inkBlack}>{`${formatPlay(e.netLamports, true)} PLAY`}</Display>
        <Text style={[mono, { color: 'rgba(26,26,26,0.6)' }]}>{formatGhs(e.netPlay)}</Text>
      </View>
    </View>
  )
}

/** Ghana-season ranks by net P&L. Wallet addresses only (no usernames on-chain). */
export function LeaderboardScreen({ onBack }: { onBack?: () => void }) {
  const myWallets = usePlayerAddresses() as string[]
  const q = useLeaderboard()
  const [all, setAll] = useState(false)
  const rows = q.data?.rows ?? []
  const shown = all ? rows : rows.slice(0, 10)
  const mine = rows.find((r) => myWallets.includes(r.wallet))
  const since = new Date(GHANA_SEASON_START * 1000).toISOString().slice(0, 10)

  return (
    <Stage>
      <TopBar title="RANKS" onBack={onBack} />
      <Plate color={C.magentaPunch}>
        <View style={{ backgroundColor: C.hiVisYellow, borderRadius: R.md, borderWidth: 2, borderColor: C.inkBlack, padding: 12 }}>
          <Tag>🇬🇭 GHANA SEASON · SINCE {since}</Tag>
          <Text style={[mono, { color: C.inkBlack, marginTop: 4 }]}>{`${rows.length} PLAYER${rows.length === 1 ? '' : 'S'} · NET P&L IN PLAY`}</Text>
        </View>
      </Plate>
      <View style={{ height: 14 }} />
      <View style={{ backgroundColor: C.boneWhite, borderRadius: R.md, borderWidth: 2, borderColor: C.inkBlack, paddingHorizontal: 14, paddingVertical: 4, minHeight: 90 }}>
        {q.isLoading ? <Text style={[mono, { color: C.inkBlack, padding: 16 }]}>READING THE LEDGER…</Text> : null}
        {!q.isLoading && rows.length === 0 ? <Text style={[mono, { color: C.inkBlack, padding: 16 }]}>NO SETTLED ROUNDS YET THIS SEASON.</Text> : null}
        {shown.map((e) => <Row key={e.wallet} e={e} me={myWallets.includes(e.wallet)} />)}
      </View>
      {rows.length > 10 ? (
        <View style={{ marginTop: 10 }}>
          <Pill label={all ? 'SHOW TOP 10' : `SHOW ALL ${rows.length}`} ghost onPress={() => setAll((v) => !v)} />
        </View>
      ) : null}
      {mine ? (
        <View style={{ marginTop: 14, backgroundColor: C.inkBlack, borderRadius: R.md, padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Display size={26} color={C.hiVisYellow}>{`#${mine.rank}`}</Display>
          <Display size={22} color={C.hiVisYellow}>{`${formatPlay(mine.netLamports, true)} PLAY`}</Display>
        </View>
      ) : null}
      <Text style={[mono, { color: C.inkBlack, opacity: 0.7, textAlign: 'center', marginTop: 12 }]}>
        {q.data?.source === 'cache' ? 'OFFLINE · SHOWING SAVED RANKS' : q.data?.source === 'url' ? 'SHOWING A HOSTED SNAPSHOT' : q.data?.source === 'chain' ? 'LIVE FROM DEVNET EVENTS' : ''}
        {q.data && q.data.unmatched > 0 ? ` · ${q.data.unmatched} OLDER ROUND(S) NOT COUNTED` : ''}
      </Text>
      <GhsNotice />
    </Stage>
  )
}
