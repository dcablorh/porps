import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useState } from 'react'

export interface PlayerPrefs {
  adult: boolean
  playMoneyAck: boolean
  lossLimitPlay: number
  lowData: boolean
  haptics: boolean
  sounds: boolean
}

const KEY = 'solgo.onboarding.v1'
export const DEFAULT_PREFS: PlayerPrefs = {
  adult: false,
  playMoneyAck: false,
  lossLimitPlay: 1000,
  lowData: false,
  haptics: true,
  sounds: true,
}

/** First-run state: done flag + responsible-play / feel prefs, persisted in AsyncStorage. */
export function useOnboarding() {
  const [state, setState] = useState<{ loaded: boolean; done: boolean; prefs: PlayerPrefs }>({
    loaded: false,
    done: false,
    prefs: DEFAULT_PREFS,
  })
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as { done: boolean; prefs: PlayerPrefs }) : null
        setState({ loaded: true, done: !!saved?.done, prefs: { ...DEFAULT_PREFS, ...saved?.prefs } })
      })
      .catch(() => setState((s) => ({ ...s, loaded: true })))
  }, [])
  const finish = useCallback(async (prefs: PlayerPrefs) => {
    setState({ loaded: true, done: true, prefs })
    await AsyncStorage.setItem(KEY, JSON.stringify({ done: true, prefs })).catch(() => undefined)
  }, [])
  return { ...state, finish }
}
