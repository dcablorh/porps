/**
 * Console sound cues (console-spec §8.2). 21 tiny synthesised WAVs in assets/sfx (scripts/gen-sfx.py), played
 * through expo-audio. One place for: preload, the ♪ pref (+ Low-data = silent), 60% volume, a per-cue
 * retrigger guard, a pool of 2 for the rapid cues, pitch via playbackRate, and "never throw".
 *
 * - Preloaded once (createAudioPlayer loads the asset immediately); nothing is created while sounds are off.
 * - System silent mode: audio mode `playsInSilentMode: false`; expo-audio's Android module also checks the ringer
 *   mode, so silent/vibrate mutes the cues. `mixWithOthers` so a music app keeps playing and no audio focus is taken.
 * - Not played while the app is backgrounded. Web: best effort inside try/catch (autoplay policies may block it).
 */
import { AppState } from 'react-native'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import { soundsEnabled } from '../data-access/player-prefs'

/* eslint-disable @typescript-eslint/no-require-imports */
const FILES = {
  'key-thock-down': require('../../../../assets/sfx/key-thock-down.wav'),
  'key-thock-up': require('../../../../assets/sfx/key-thock-up.wav'),
  'key-tick-down': require('../../../../assets/sfx/key-tick-down.wav'),
  'key-locked-thud': require('../../../../assets/sfx/key-locked-thud.wav'),
  'lever-grab': require('../../../../assets/sfx/lever-grab.wav'),
  'lever-clack-up': require('../../../../assets/sfx/lever-clack-up.wav'),
  'lever-clack-down': require('../../../../assets/sfx/lever-clack-down.wav'),
  'lever-return-tick': require('../../../../assets/sfx/lever-return-tick.wav'),
  'lever-fire': require('../../../../assets/sfx/lever-fire.wav'),
  'dial-tick': require('../../../../assets/sfx/dial-tick.wav'),
  'knob-end-bump': require('../../../../assets/sfx/knob-end-bump.wav'),
  'knob-locked': require('../../../../assets/sfx/knob-locked.wav'),
  'mode-switch-whoosh': require('../../../../assets/sfx/mode-switch-whoosh.wav'),
  'boot-hum': require('../../../../assets/sfx/boot-hum.wav'),
  'boot-chime': require('../../../../assets/sfx/boot-chime.wav'),
  'win-stamp': require('../../../../assets/sfx/win-stamp.wav'),
  'confetti-flutter': require('../../../../assets/sfx/confetti-flutter.wav'),
  'loss-boop': require('../../../../assets/sfx/loss-boop.wav'),
  'wheel-ratchet': require('../../../../assets/sfx/wheel-ratchet.wav'),
  'wheel-land': require('../../../../assets/sfx/wheel-land.wav'),
  'ink-roll': require('../../../../assets/sfx/ink-roll.wav'),
} as const
/* eslint-enable @typescript-eslint/no-require-imports */

export type SfxCue = keyof typeof FILES

/** Rapid cues get two players so a retrigger doesn't cut the previous blip. */
const POOLED: ReadonlySet<SfxCue> = new Set(['dial-tick', 'wheel-ratchet', 'key-tick-down'])
/** Minimum gap between retriggers of the same cue (ms). */
const MIN_GAP: Partial<Record<SfxCue, number>> = { 'dial-tick': 25, 'wheel-ratchet': 60 }
const VOLUME = 0.6

const pools = new Map<SfxCue, { players: AudioPlayer[]; next: number }>()
const lastPlayed = new Map<SfxCue, number>()
let started = false
let active = AppState.currentState === 'active'

AppState.addEventListener('change', (s) => {
  active = s === 'active'
})

function make(cue: SfxCue): AudioPlayer | null {
  try {
    const p = createAudioPlayer(FILES[cue], { updateInterval: 2000 })
    p.volume = VOLUME
    p.shouldCorrectPitch = false
    return p
  } catch {
    return null
  }
}

/** Create every player now (call once the prefs are loaded and sounds are on). Safe to call repeatedly. */
export function preloadSfx() {
  if (started || !soundsEnabled()) return
  started = true
  void setAudioModeAsync({
    playsInSilentMode: false,
    interruptionMode: 'mixWithOthers',
    allowsRecording: false,
    shouldPlayInBackground: false,
  }).catch(() => undefined)
  ;(Object.keys(FILES) as SfxCue[]).forEach((cue) => {
    const players = [make(cue), ...(POOLED.has(cue) ? [make(cue)] : [])].filter((p): p is AudioPlayer => !!p)
    pools.set(cue, { players, next: 0 })
  })
}

/** Release everything (not needed in normal use; the console lives as long as the app). */
export function releaseSfx() {
  pools.forEach(({ players }) => players.forEach((p) => p.release()))
  pools.clear()
  started = false
}

/**
 * Play one cue. `rate` shifts the pitch (1 = as recorded; dial-tick steps up a semitone per detent).
 * Fire-and-forget; silently does nothing when sounds are off / Low-data / backgrounded / not yet loaded.
 */
export function sfx(cue: SfxCue, rate = 1) {
  if (!active || !soundsEnabled()) return
  if (!started) preloadSfx()
  const entry = pools.get(cue)
  if (!entry || entry.players.length === 0) return
  const now = Date.now()
  if (now - (lastPlayed.get(cue) ?? 0) < (MIN_GAP[cue] ?? 0)) return
  lastPlayed.set(cue, now)
  const p = entry.players[entry.next]
  entry.next = (entry.next + 1) % entry.players.length
  try {
    p.volume = VOLUME
    if (rate !== p.playbackRate) p.playbackRate = rate
    void p.seekTo(0).catch(() => undefined)
    p.play()
  } catch {
    /* a failed blip must never break a bet */
  }
}

/** Pitch for dial detents: +1 semitone per step, centred so the middle of the dial is as recorded. */
export const dialRate = (index: number, mid = 3) => Math.min(1.6, Math.max(0.7, 2 ** ((index - mid) / 12)))
