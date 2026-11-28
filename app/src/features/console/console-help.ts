/**
 * Words for the console's discoverability layer: the one-line instruction strip, the long-press tooltips,
 * the first-run tour and the per-mode "How to play" sheet. Plain words first, symbols second.
 */
import type { ConsoleModeKey } from './console-modes'
import type { LeverPos } from './switch-lever'

export type ControlId = 'mode' | 'stake' | 'lever' | 'press' | 'menu' | 'sound' | 'help' | 'session'

/** Long-press tooltips (what the control does, in one or two short sentences). */
export const CONTROL_TIPS: Record<ControlId, string> = {
  mode: 'MODE dial: turn it (or tap its left/right half) to switch game. The game changes when you let go.',
  stake: 'STAKE dial: turn it to set how much you bet: 10 to 250 PLAY (0.01–0.25 devnet SOL).',
  lever: 'UP / DOWN lever: pull it UP if you think SOL will rise, DOWN if you think it will fall. You can also tap ▲UP or ▼DN.',
  press: 'BET key: places your bet. Its label always says what it will do next, and the line above explains why it is grey.',
  menu: 'MENU: your wallet, your bets, ranks and settings (haptics, limits).',
  sound: 'SOUND: tap to turn sound effects on or off. Haptics live in Menu → Settings.',
  help: 'HELP: how to play this game, and a replay of the quick tour.',
  session: 'SESSION: your trading budget sits on a key on this phone, so bets need no wallet popup. Tap it to END the session and get the balance back, or to RESUME it.',
}

export interface TourStep {
  target: 'mode' | 'lever' | 'stake' | 'press' | 'menu'
  title: string
  body: string
}

export const TOUR_STEPS: TourStep[] = [
  { target: 'mode', title: '1 · PICK A GAME', body: 'Turn the MODE dial to switch between Up/Down, Range, Lucky, Moonshot and Arcade.' },
  { target: 'lever', title: '2 · MAKE YOUR CALL', body: 'Pull the lever UP if you think SOL rises, DOWN if it falls.' },
  { target: 'stake', title: '3 · SET YOUR STAKE', body: 'Turn the STAKE dial to choose how much to bet. The amount in SOL shows on screen.' },
  { target: 'press', title: '4 · BET', body: 'Press the big yellow key to place the bet. Its label tells you what it will do.' },
  { target: 'menu', title: '5 · WALLET & HELP', body: 'MENU has your wallet, bets and settings. Start a session to sign once and trade without popups. ? HELP replays this tour. Long-press any control to see what it does.' },
]

export const HOW_TO_PLAY: Record<ConsoleModeKey, { title: string; steps: string[] }> = {
  updown: {
    title: 'UP / DOWN',
    steps: [
      'Pick a round length at the top (30s, 60s or 5m).',
      'Pull the lever UP if you think SOL ends higher, DOWN if lower.',
      'Turn STAKE to set your bet, then press CALL.',
      'Right call pays 1.9x your stake. The Pyth price decides.',
    ],
  },
  range: {
    title: 'RANGE',
    steps: [
      'You win if SOL stays inside the band until the round ends.',
      'Push the lever ▲ to tighten the band (pays more) or ▼ to widen it (safer).',
      'Turn STAKE, then press LOCK BAND.',
    ],
  },
  lucky: {
    title: 'LUCKY',
    steps: ['Pull the lever DOWN or press SPIN to spin the wheel.', 'The wheel lands on a payout. The stake is a fixed 25 PLAY.', 'Spin again whenever you like.'],
  },
  moonshot: {
    title: 'MOONSHOT',
    steps: [
      'Lever ▲ = LONG (SOL goes up), ▼ = SHORT (SOL goes down).',
      'Pick leverage and a window on screen; higher leverage pays more but liquidates sooner.',
      'Turn STAKE, then press LAUNCH.',
    ],
  },
  arcade: {
    title: 'ARCADE',
    steps: ['Free practice games: no stake, no wallet needed.', 'Press PLAY (or push the lever ▲) to start Tick Sniper.', 'Tap the BET key when the tick lands in the slot.'],
  },
}

/** Default one-line instruction for a mode (screens may override with useConsoleHint). */
export function defaultHint(mode: ConsoleModeKey, lever: LeverPos | null): string {
  switch (mode) {
    case 'updown':
      return lever === 'up' || lever === 'down'
        ? `You called ${lever.toUpperCase()}. Turn STAKE, then press CALL to bet.`
        : 'Pull the lever UP or DOWN to predict where SOL goes next.'
    case 'range':
      return 'Lever ▲ tightens the band, ▼ widens it. Then press LOCK BAND.'
    case 'lucky':
      return 'Pull the lever DOWN or press SPIN to spin the wheel.'
    case 'moonshot':
      return 'Lever ▲ LONG or ▼ SHORT, pick leverage, then press LAUNCH.'
    case 'arcade':
      return 'Free practice. Press PLAY to start Tick Sniper.'
  }
}

/** Why the BET key is grey, in words, from its label. */
export function disabledReason(label: string): string | null {
  const l = label.toUpperCase()
  if (l.startsWith('PICK')) return 'Pick a side first: pull the lever UP or DOWN.'
  if (l.startsWith('LOCKED')) return 'Your round is live. Lever and stake unlock when it settles.'
  if (l.startsWith('PAUSED')) return 'Betting is paused on-chain right now. Try again shortly.'
  if (l.startsWith('WAITING')) return 'Waiting for the Pyth price feed before you can bet.'
  if (l.startsWith('COMING')) return 'This game is not live yet.'
  if (l.startsWith('OPENING') || l.endsWith('…')) return 'Sending your bet. Approve it in your wallet if asked.'
  return null
}
