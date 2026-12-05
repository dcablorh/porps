import { useEffect, useMemo, useState } from 'react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import type { Address } from '@solana/kit'
import { useBalanceQuery } from '../account/data-access/use-balance-query'
import { historyStats, toLiveRow, toSettledRow, type LiveBetRow } from './data-access/bet-view-model'
import { formatPlay } from './data-access/play-units'
import { RELAYER_URL } from './data-access/relayer'
import { useBetHistory } from './data-access/use-bet-history'
import { usePythPrice } from './data-access/use-pyth-price'
import { usePorpsPositions } from './data-access/use-porps-positions'
import { usePorpsProgram } from './data-access/use-porps-program'
import { PositionsView, type BetsTab } from './ui/porps-ui-positions'

function useNowSecs() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

/** Container for My Bets: wires chain + relayer data into the presentational view. */
export function PorpsPositions() {
  const { chain } = useMobileWallet()
  const now = useNowSecs()
  const [tab, setTab] = useState<BetsTab>('live')
  const positions = usePorpsPositions()
  const history = useBetHistory()
  const price = usePythPrice()
  const balance = useBalanceQuery()
  const { settleMutation } = usePorpsProgram()
  const hasKeeper = !!RELAYER_URL

  const live = useMemo(
    () => (positions.data ?? []).map((p) => toLiveRow(p, price.data?.price, now, hasKeeper)),
    [positions.data, price.data?.price, now, hasKeeper],
  )
  const settledEntries = history.data ?? []
  const settled = useMemo(() => settledEntries.map(toSettledRow), [settledEntries])
  const stats = useMemo(() => historyStats(settledEntries, now), [settledEntries, now])
  const cluster = String(chain).includes('devnet')
    ? '?cluster=devnet'
    : '?cluster=custom&customUrl=http%3A%2F%2Flocalhost%3A8899'

  function onSettle(row: LiveBetRow) {
    settleMutation.mutate({ user: row.user as Address, position: row.position as Address, assetIndex: row.assetIndex })
  }

  return (
    <PositionsView
      balancePlay={balance.data != null ? formatPlay(balance.data) : '—'}
      stats={stats}
      tab={tab}
      onTab={setTab}
      live={live}
      settled={settled}
      settledNote={
        hasKeeper ? undefined : 'Settled history comes from the PORPS relayer (set EXPO_PUBLIC_RELAYER_URL).'
      }
      autoSettleCopy={hasKeeper ? 'KEEPER SETTLES AT EXPIRY' : 'TAP SETTLE AFTER EXPIRY'}
      onSettle={onSettle}
      settlingKey={settleMutation.isPending ? settleMutation.variables?.position : undefined}
      explorerUrl={(sig) => `https://explorer.solana.com/tx/${sig}${cluster}`}
    />
  )
}
