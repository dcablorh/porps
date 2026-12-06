/**
 * My Bets: header + balance chip, stat cards, LIVE / SETTLED tabs, live rows with countdown and status, settled rows
 * from the relayer's event index. Presentational only: data comes in as view models.
 *
 * Arcade-sketchpad: rows are flat on a paper card separated by hairlines (not dashed), the settle action is a small
 * Highlighter pill, and amounts are pixels. Win = yellow chip, loss = red chip, never green.
 */
import { Linking, Pressable, Text, View } from 'react-native'
import { CARD_SHADOW } from '../../theme/pop-theme'
import type { LiveBetRow, SettledBetRow } from '../data-access/bet-view-model'
import { EmptyBets } from './porps-ui-states'
import {
  CountdownBadge,
  Plate,
  ResultAvatar,
  StatCard,
  StatusPill,
  tabular,
} from './porps-ui-primitives'
import { Display, Segmented } from '../modes/ui'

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
    <View className={`flex-row items-center gap-3 py-3.5 ${last ? '' : 'border-b border-lcd-line'}`}>
      <CountdownBadge secondsLeft={row.secondsLeft} progress={row.progress} accent={row.accent} />
      <View className="flex-1">
        <Text className="font-ui text-[15px] text-lcd-text">{row.title}</Text>
        <Text className="mt-0.5 font-body text-[11px] text-lcd-dim" numberOfLines={1} style={tabular}>
          {row.detail}
        </Text>
      </View>
      <View className="items-end gap-1.5">
        {row.canSettle ? (
          <Pressable
            disabled={busy}
            onPress={onSettle}
            accessibilityRole="button"
            accessibilityLabel={`Settle ${row.title}`}
            className={`rounded-full px-3.5 py-1.5 active:opacity-80 ${busy ? 'bg-lcd-panel2' : 'bg-lcd-yellow'}`}
          >
            <Text className={`font-mono text-[10px] uppercase tracking-[0.07em] ${busy ? 'text-lcd-dim' : 'text-lcd-ink'}`}>
              {busy ? 'Settling…' : 'Settle'}
            </Text>
          </Pressable>
        ) : (
          <StatusPill label={row.pill.label} tone={row.pill.tone} />
        )}
        <Text className="font-display text-[17px] leading-none text-lcd-text" style={tabular}>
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
  const color = row.tone === 'down' ? 'text-lcd-red' : 'text-lcd-text'
  return (
    <Pressable
      disabled={!row.settleSig}
      onPress={() => row.settleSig && Linking.openURL(explorerUrl(row.settleSig))}
      accessibilityRole="link"
      className={`flex-row items-center gap-3 py-3.5 ${last ? '' : 'border-b border-lcd-line'}`}
    >
      <ResultAvatar glyph={row.avatar.glyph} tone={row.avatar.tone} />
      <View className="flex-1">
        <Text className="font-ui text-[15px] text-lcd-text">{row.title}</Text>
        <Text className="mt-0.5 font-body text-[11px] text-lcd-dim" numberOfLines={1} style={tabular}>
          {row.detail}
        </Text>
      </View>
      <Text className={`font-display text-[20px] leading-none ${color}`} style={tabular}>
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
        <Text className="font-mono text-[10px] uppercase tracking-[0.1em] text-lcd-dim">Balance</Text>
        <View className="flex-row items-baseline gap-1.5 rounded-full bg-lcd-panel px-3.5 py-2" style={CARD_SHADOW}>
          <Display size={20}>{p.balancePlay}</Display>
          <Text className="font-mono text-[10px] uppercase tracking-[0.07em] text-lcd-dim">Play</Text>
        </View>
      </View>
      <View className="mb-4 flex-row gap-2">
        <StatCard
          label="Today P/L"
          value={p.stats.todayPl}
          tone={p.stats.todayTone === 'plain' ? 'plain' : p.stats.todayTone}
        />
        <StatCard label="Win rate" value={p.stats.winRate} />
        <StatCard label="Streak" value={p.stats.streak} highlight />
      </View>
      <View className="mb-4">
        <Segmented<BetsTab>
          items={[
            { key: 'live', label: `Live · ${p.live.length}` },
            { key: 'settled', label: `Settled · ${p.settled.length}` },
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
        <View className="rounded-[28px] bg-lcd-panel px-5 py-2" style={CARD_SHADOW}>
          {p.settled.length === 0 ? (
            <Text className="py-3 font-body text-[14px] text-lcd-dim">{p.settledNote ?? 'No settled bets yet.'}</Text>
          ) : (
            p.settled.map((r, i) => (
              <SettledRow key={r.key} row={r} last={i === p.settled.length - 1} explorerUrl={p.explorerUrl} />
            ))
          )}
        </View>
      )}
      <View className="mt-3 flex-row justify-between">
        <Text className="font-body text-[10px] text-lcd-dim">{p.autoSettleCopy}</Text>
        <Text className="font-body text-[10px] text-lcd-dim">Settled on-chain ↗</Text>
      </View>
    </View>
  )
}
