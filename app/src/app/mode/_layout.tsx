import { Slot, useGlobalSearchParams } from 'expo-router'
import { ConsoleGate, consoleOnThisPlatform } from '../../features/console/console-gate'
import { isConsoleMode } from '../../features/console/console-modes'

/**
 * /mode/* layout. Playable modes render inside one persistent console shell, so the deck
 * stays mounted while ModeDial swaps the screen. /mode/ranks stays outside (spec §6).
 */
export default function ModeLayout() {
  const { mode } = useGlobalSearchParams<{ mode: string }>()
  if (!consoleOnThisPlatform || !isConsoleMode(mode)) return <Slot />
  return (
    <ConsoleGate mode={mode}>
      <Slot />
    </ConsoleGate>
  )
}
