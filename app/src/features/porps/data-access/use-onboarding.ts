import { usePrefsState, finishOnboarding } from './player-prefs'

export { DEFAULT_PREFS, type PlayerPrefs } from './player-prefs'

/** First-run state: done flag + responsible-play / feel prefs (shared store, persisted in AsyncStorage). */
export function useOnboarding() {
  const s = usePrefsState()
  return { loaded: s.loaded, done: s.done, prefs: s.prefs, finish: async (p: typeof s.prefs) => finishOnboarding(p) }
}
