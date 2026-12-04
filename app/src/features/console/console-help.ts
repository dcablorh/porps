/**
 * Words for the console's discoverability layer: the one-line instruction strip, the long-press tooltips,
 * the first-run tour and the per-mode "How to play" sheet. Plain words first, symbols second.
 */
import type { ConsoleModeKey, LeverPos } from './console-modes'

export type ControlId = 'home' | 'stake' | 'call' | 'press' | 'menu' | 'help' | 'session'

/** Long-press tooltips (what the control does, in one or two short sentences). */
export const CONTROL_TIPS: Record<ControlId, string> = {
  home: 'HOME: shows the game list. Move with the green keys or the wheel, then press PLAY.',
  stake: 'STAKE wheel: roll it up to bet more, down to bet less: 10 to 250 PLAY (0.01–0.25 devnet SOL).',
  call: 'GREEN keys: make your call. ▲ means SOL rises, ▼ means it falls (each game prints its own words on them).',
  press: 'RED key: places your bet. Its label always says what it will do next, and the line beside it explains why it is dim.',
  menu: 'MENU: your wallet, your bets, ranks and settings (shell colour, sound, haptics, limits).',
  help: 'HELP: how to play this game, and a replay of the quick tour.',
  session: 'SESSION: your trading budget sits on a key on this phone, so bets need no wallet popup. Tap it to END the session and get the balance back, or to RESUME it.',
}

export interface TourStep {
  target: 'home' | 'call' | 'stake' | 'press' | 'menu'
  title: string
  body: string
}

export const TOUR_STEPS: TourStep[] = [
  { target: 'home', title: '1 · PICK A GAME', body: 'Press HOME to choose Up/Down, Range, Lucky, Moonshot or Arcade.' },
  { target: 'call', title: '2 · MAKE YOUR CALL', body: 'Press the green ▲ key if you think SOL rises, ▼ if it falls.' },
  { target: 'stake', title: '3 · SET YOUR STAKE', body: 'Roll the yellow wheel to choose how much to bet. The little window shows it.' },
  { target: 'press', title: '4 · BET', body: 'Press the red key to place the bet. Its label tells you what it will do.' },
  { target: 'menu', title: '5 · WALLET & HELP', body: 'MENU has your wallet, bets and settings. Start a session to sign once and trade without popups. ? HELP replays this tour. Long-press any control to see what it does.' },
]

export const HOW_TO_PLAY: Record<ConsoleModeKey, { title: string; steps: string[] }> = {
  updown: {
    title: 'UP / DOWN',
    steps: [
      'Pick a round length at the top (30s, 60s or 5m).',
      'Press the green ▲ key if you think SOL ends higher, ▼ if lower.',
      'Roll the yellow wheel to set your bet, then press the red CALL key.',
      'Right call pays 1.9x your stake. The Pyth price decides.',
    ],
  },
  range: {
    title: 'RANGE',
    steps: [
      'You win if SOL stays inside the band until the round ends.',
      'Press ▲ to tighten the band (pays more) or ▼ to widen it (safer).',
      'Roll the wheel, then press the red LOCK BAND key.',
    ],
  },
  lucky: {
    title: 'LUCKY',
    steps: ['Press the green SPIN key or the red key to spin.', 'The wheel lands on a payout. The stake is a fixed 25 PLAY.', 'Spin again whenever you like.'],
  },
  moonshot: {
    title: 'MOONSHOT',
    steps: [
      '▲ = LONG (SOL goes up), ▼ = SHORT (SOL goes down).',
      'Pick leverage and a window on screen; higher leverage pays more but liquidates sooner.',
      'Roll the wheel, then press the red LAUNCH key.',
    ],
  },
  arcade: {
    title: 'ARCADE',
    steps: ['Free practice games: no stake, no wallet needed.', 'Press the red PLAY key (or ▲ GO) to start Tick Sniper.', 'Press ▲ or the red key when the tick lands in the slot.'],
  },
}

/** Default one-line instruction for a mode (screens may override with useConsoleHint). */
export function defaultHint(mode: ConsoleModeKey, lever: LeverPos | null): string {
  switch (mode) {
    case 'updown':
      return lever === 'up' || lever === 'down'
        ? `You called ${lever.toUpperCase()}. Roll the wheel, then press the red key.`
        : 'Press ▲ or ▼ to call where SOL goes next.'
    case 'range':
      return '▲ tightens the band, ▼ widens it. Then press LOCK BAND.'
    case 'lucky':
      return 'Press SPIN to spin the wheel.'
    case 'moonshot':
      return '▲ LONG or ▼ SHORT, pick leverage, then LAUNCH.'
    case 'arcade':
      return 'Free practice. Press PLAY to start Tick Sniper.'
  }
}

/** Why the BET key is grey, in words, from its label. */
export function disabledReason(label: string): string | null {
  const l = label.toUpperCase()
  if (l.startsWith('PICK')) return 'Pick a side first: press ▲ or ▼.'
  if (l.startsWith('LOCKED')) return 'Your round is live. Keys unlock when it settles.'
  if (l.startsWith('PAUSED')) return 'Betting is paused on-chain right now. Try again shortly.'
  if (l.startsWith('WAITING')) return 'Waiting for the Pyth price feed before you can bet.'
  if (l.startsWith('COMING')) return 'This game is not live yet.'
  if (l.startsWith('OPENING') || l.endsWith('…')) return 'Sending your bet. Approve it in your wallet if asked.'
  return null
}
