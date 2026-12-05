/**
 * Result effects (console-spec §8 rows 15/16). Screens call playResultFx(won) when a round
 * resolves; the haptics always fire, and the ConsoleHost (if mounted) animates the device:
 * win shake (420ms) or loss wobble (620ms) with RN Animated.
 */
import { hHeavyAfter, hLossReject, hWinConfirm } from '../porps/modes/haptic'
import { sfx } from '../porps/modes/sfx'

/** `net` is the signed result in plain words (e.g. "+45 PLAY"), shown on the win / loss screen. */
type Listener = (won: boolean, net?: string) => void
const listeners = new Set<Listener>()
export const onResultFx = (l: Listener) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Dedupe: a round can report its result from two places (screen + current-round card). */
let lastAt = 0
export function playResultFx(won: boolean, net?: string) {
  const now = Date.now()
  if (now - lastAt < 1500) return
  lastAt = now
  if (won) {
    hWinConfirm()
    hHeavyAfter(140)
    sfx('win-stamp') // confetti-flutter stays unused: there is no confetti visual to match
  } else {
    hLossReject()
    sfx('loss-boop')
  }
  listeners.forEach((l) => l(won, net))
}
