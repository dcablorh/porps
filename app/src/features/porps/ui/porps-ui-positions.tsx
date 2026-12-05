/**
 * My Bets (mockup 13-positions-history): header + balance chip, stat cards,
 * LIVE / SETTLED tabs, live rows with countdown and status, settled rows from
 * the relayer's event index. Presentational only: data comes in as view models.
 */
import { Linking, Pressable, Text, View } from 'react-native'
import type { LiveBetRow, SettledBetRow } from '../data-access/bet-view-model'
import { EmptyBets } from './porps-ui-states'
import {
  BalanceChip,
  CountdownBadge,
  Plate,
  ResultAvatar,
  Segmented,
  StatCard,
  StatusPill,
  tabular,
} from './porps-ui-primitives'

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
      className={`flex-row items-center gap-3 py-3 ${last ? '' : 'border-b-2 border-dashed border-lcd-line'}`}
    >
      <CountdownBadge secondsLeft={row.secondsLeft} progress={row.progress} accent={row.accent} />
      <View className="flex-1">
        <Text className="font-ui text-[16px] font-extrabold text-lcd-text">{row.title}</Text>
        <Text className="font-mono text-[11px] text-lcd-dim" numberOfLines={1} style={tabular}>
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
            className="rounded-full bg-lcd-green px-3 py-1 border-2 border-lcd-line border-b-[5px] border-b-[#1c1c1c] active:translate-y-[3px] active:border-b-2"
          >
            <Text className="font-mono text-[11px] font-bold tracking-[0.08em] text-lcd-ink">
              {busy ? 'SETTLING…' : 'SETTLE'}
            </Text>
          </Pressable>
        ) : (
          <StatusPill label={row.pill.label} tone={row.pill.tone} />
        )}
        <Text className="font-mono text-[11px] text-lcd-text" style={tabular}>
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
  const color = row.tone === 'up' ? 'text-lcd-text' : row.tone === 'down' ? 'text-lcd-red' : 'text-lcd-text'
  return (
    <Pressable
      disabled={!row.settleSig}
      onPress={() => row.settleSig && Linking.openURL(explorerUrl(row.settleSig))}
      accessibilityRole="link"
      className={`flex-row items-center gap-3 py-3 ${last ? '' : 'border-b-2 border-dashed border-lcd-line'}`}
    >
      <ResultAvatar glyph={row.avatar.glyph} tone={row.avatar.tone} />
      <View className="flex-1">
        <Text className="font-ui text-[16px] font-extrabold text-lcd-text">{row.title}</Text>
        <Text className="font-mono text-[11px] text-lcd-dim" numberOfLines={1} style={tabular}>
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
      {/* The page's top bar already says MY BETS; this row only carries the balance. */}
      <View className="mb-4 flex-row items-center justify-between">
        <Text className="font-mono text-[11px] font-bold tracking-[0.12em] text-lcd-dim">BALANCE</Text>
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
        <View className="rounded-[28px] border-2 border-lcd-line bg-lcd-panel px-5 py-2">
          {p.settled.length === 0 ? (
            <Text className="py-3 font-ui text-[15px] text-lcd-dim">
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
        <Text className="font-mono text-[11px] tracking-[0.06em] text-lcd-dim">{p.autoSettleCopy}</Text>
        <Text className="font-mono text-[11px] tracking-[0.06em] text-lcd-dim">SETTLED ON-CHAIN ↗</Text>
      </View>
    </View>
  )
}
