import type { ComponentType } from 'react'
import { ArcadeScreen } from './arcade/arcade-screen'
import { LeaderboardScreen } from './leaderboard-screen'
import { LuckyScreen } from './lucky-screen'
import { MoonshotScreen } from './moonshot-screen'

/** Screens added by the modes work. UpDown and Range remain the existing feature screens. */
export type SolgoMode = 'lucky' | 'moonshot' | 'arcade' | 'ranks'

export interface ModeScreenProps {
  onBack?: () => void
}

export const MODE_SCREENS: Record<SolgoMode, ComponentType<ModeScreenProps>> = {
  lucky: LuckyScreen,
  moonshot: MoonshotScreen,
  arcade: ArcadeScreen,
  ranks: LeaderboardScreen,
}

/** For building a menu / grid. `staked` = needs a wallet and moves devnet SOL. */
export const MODE_LIST: { key: SolgoMode; title: string; blurb: string; staked: boolean }[] = [
  { key: 'lucky', title: 'LUCKY SPIN', blurb: 'Spin the wheel for a strike and a multiplier.', staked: true },
  { key: 'moonshot', title: 'MOONSHOT', blurb: 'Leveraged long or short with a hard cap.', staked: true },
  { key: 'arcade', title: 'ARCADE', blurb: 'Free skill games. Earn season points.', staked: false },
  { key: 'ranks', title: 'RANKS', blurb: 'Ghana season leaderboard.', staked: false },
]

export const isSolgoMode = (v: unknown): v is SolgoMode => typeof v === 'string' && v in MODE_SCREENS

/** One import to render any of the new screens: <ModeRouter mode="lucky" onBack={router.back} /> */
export function ModeRouter({ mode, onBack }: { mode: SolgoMode } & ModeScreenProps) {
  const Screen = MODE_SCREENS[mode]
  return <Screen onBack={onBack} />
}
