/**
 * My Bets (mockup 13-positions-history): header + balance chip, stat cards,
 * LIVE / SETTLED tabs, live rows with countdown and status, settled rows from
 * the relayer's event index. Presentational only: data comes in as view models.
 */
import { Linking, Pressable, Text, View } from 'react-native'
import type { LiveBetRow, SettledBetRow } from '../data-access/bet-view-model'
import { EmptyBets } from './solgo-ui-states'
import {
  BalanceChip,
  CountdownBadge,
  Plate,
  ResultAvatar,
  Segmented,
  StatCard,
  StatusPill,
  tabular,
} from './solgo-ui-primitives'

export type BetsTab = 'live' | 'settled'

export interface PositionsViewProps {
  balancePlay: string
  stats: { todayPl: string; todayTone: 'up' | 'down' | 'plain'; winRate: string; streak: string }
  tab: BetsTab
  onTab: (t: BetsTab) => void
  live: LiveBetRow[]
  settled: SettledBetRow[]
  settledNote?: string
  autoSettleCopy: string
  onSettle: (row: LiveBetRow) => void
  settlingKey?: string
  explorerUrl: (sig: string) => string
}

function LiveRow({
  row,
  last,
  onSettle,
  busy,
}: {
  row: LiveBetRow
  last: boolean
  onSettle: () => void
  busy: boolean
}) {
  return (
    <View
      className={`flex-row items-center gap-3 py-3 ${last ? '' : 'border-b-[1.5px] border-dashed border-ink-black/25'}`}
    >
      <CountdownBadge secondsLeft={row.secondsLeft} progress={row.progress} accent={row.accent} />
      <View className="flex-1">
        <Text className="font-ui text-[16px] font-extrabold text-ink-black">{row.title}</Text>
        <Text className="font-mono text-[11px] text-ink-black/60" numberOfLines={1} style={tabular}>
          {row.detail}
        </Text>
      </View>
      <View className="items-end gap-1">
        {row.canSettle ? (
          <Pressable
            disabled={busy}
            onPress={onSettle}
            accessibilityRole="button"
            accessibilityLabel={`Settle ${row.title}`}
            className="rounded-full border-2 border-ink-black bg-bone-white px-3 py-1.5 active:bg-hi-vis-yellow"
          >
            <Text className="font-mono text-[11px] font-bold tracking-[0.08em] text-ink-black">
              {busy ? 'SETTLING…' : 'SETTLE'}
            </Text>
          </Pressable>
        ) : (
          <StatusPill label={row.pill.label} tone={row.pill.tone} />
        )}
        <Text className="font-mono text-[11px] text-ink-black" style={tabular}>
          {row.stakeToPayout}
        </Text>
      </View>
    </View>
  )
}

function SettledRow({
  row,
  last,
  explorerUrl,
}: {
  row: SettledBetRow
  last: boolean
  explorerUrl: (s: string) => string
}) {
  const color = row.tone === 'up' ? 'text-matcha-ink' : row.tone === 'down' ? 'text-red-ink' : 'text-ink-black'
  return (
    <Pressable
      disabled={!row.settleSig}
      onPress={() => row.settleSig && Linking.openURL(explorerUrl(row.settleSig))}
      accessibilityRole="link"
      className={`flex-row items-center gap-3 py-3 ${last ? '' : 'border-b-[1.5px] border-dashed border-ink-black/25'}`}
    >
      <ResultAvatar glyph={row.avatar.glyph} tone={row.avatar.tone} />
      <View className="flex-1">
        <Text className="font-ui text-[16px] font-extrabold text-ink-black">{row.title}</Text>
        <Text className="font-mono text-[11px] text-ink-black/60" numberOfLines={1} style={tabular}>
          {row.detail}
        </Text>
      </View>
      <Text className={`font-mono text-[16px] font-bold ${color}`} style={tabular}>
        {row.amount}
      </Text>
    </Pressable>
  )
}

export function PositionsView(p: PositionsViewProps) {
  return (
    <View className="w-full max-w-sm">
      <View className="mb-4 flex-row items-center justify-between">
        <Text className="font-display text-[40px] font-black uppercase leading-none text-ink-black">My Bets</Text>
        <BalanceChip amount={p.balancePlay} />
      </View>
      <View className="mb-4 flex-row gap-2">
        <StatCard
          label="TODAY P/L"
          value={p.stats.todayPl}
          tone={p.stats.todayTone === 'plain' ? 'plain' : p.stats.todayTone}
        />
        <StatCard label="WIN RATE" value={p.stats.winRate} />
        <StatCard label="STREAK" value={p.stats.streak} highlight />
      </View>
      <View className="mb-4">
        <Segmented<BetsTab>
          items={[
            { id: 'live', label: `LIVE · ${p.live.length}` },
            { id: 'settled', label: `SETTLED · ${p.settled.length}` },
          ]}
          value={p.tab}
          onChange={p.onTab}
        />
      </View>
      {p.tab === 'live' ? (
        <Plate>
          {p.live.length === 0 ? (
            <EmptyBets />
          ) : (
            p.live.map((r, i) => (
              <LiveRow
                key={r.key}
                row={r}
                last={i === p.live.length - 1}
                onSettle={() => p.onSettle(r)}
                busy={p.settlingKey === r.key}
              />
            ))
          )}
        </Plate>
      ) : (
        <View className="rounded-md border-2 border-ink-black bg-bone-white p-[14px]">
          {p.settled.length === 0 ? (
            <Text className="py-3 font-ui text-[15px] text-ink-black/70">
              {p.settledNote ?? 'No settled bets yet.'}
            </Text>
          ) : (
            p.settled.map((r, i) => (
              <SettledRow key={r.key} row={r} last={i === p.settled.length - 1} explorerUrl={p.explorerUrl} />
            ))
          )}
        </View>
      )}
      <View className="mt-3 flex-row justify-between">
        <Text className="font-mono text-[11px] tracking-[0.06em] text-ink-black">{p.autoSettleCopy}</Text>
        <Text className="font-mono text-[11px] tracking-[0.06em] text-ink-black">SETTLED ON-CHAIN ↗</Text>
      </View>
    </View>
  )
}
