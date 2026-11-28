/**
 * Console wiring. Screens stay the owners of their logic and *register* what the deck
 * keys should do; the host renders the keys. Handlers are proxied through refs, so the
 * host only re-renders when a label / value / disabled flag changes, never per frame.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { LeverFire, LeverPos } from './switch-lever'
import { DEFAULT_STAKE, LUCKY_FIXED_STAKE, type ConsoleModeKey } from './console-modes'

export interface PressCfg {
  label: string
  pill?: string
  disabled?: boolean
  busy?: boolean
  a11y?: string
  /** Fire on press-in (timing games). */
  instant?: boolean
  onPress?: () => void
}

export type LeverCfg =
  | { kind: 'latched'; value: LeverPos; onChange: (p: LeverPos) => void }
  | { kind: 'momentary'; onFire: (p: LeverFire) => void }

export interface Slots {
  press: PressCfg | null
  lever: LeverCfg | null
  /** A tx is signing/confirming or a round is live: lever + stake lock (spec §2). */
  locked: { on: boolean } | null
  /** Optional one-line instruction for the hint strip (falls back to the mode's default). */
  hint: { text: string; tone?: 'warn' } | null
}

interface Ctx {
  /** v=null releases the slot only if `owner` holds it (children register before parents). */
  set: <K extends keyof Slots>(k: K, v: Slots[K], owner: object) => void
  stakes: Record<ConsoleModeKey, number>
  setStake: (m: ConsoleModeKey, v: number) => void
}

const ConsoleCtx = createContext<Ctx | null>(null)
const STORE_KEY = 'solgo.console.v1'

interface Stored {
  lastMode?: ConsoleModeKey
  stakes?: Partial<Record<ConsoleModeKey, number>>
}

export async function loadConsoleStore(): Promise<Stored> {
  try {
    return JSON.parse((await AsyncStorage.getItem(STORE_KEY)) ?? '{}') as Stored
  } catch {
    return {}
  }
}
async function patchConsoleStore(patch: Stored) {
  const cur = await loadConsoleStore()
  await AsyncStorage.setItem(STORE_KEY, JSON.stringify({ ...cur, ...patch, stakes: { ...cur.stakes, ...patch.stakes } })).catch(() => {})
}
export const rememberMode = (m: ConsoleModeKey) => patchConsoleStore({ lastMode: m })

export function useConsoleProviderState() {
  const [slots, setSlots] = useState<Slots>({ press: null, lever: null, locked: null, hint: null })
  const owners = useRef<Partial<Record<keyof Slots, object>>>({})
  const [stakes, setStakes] = useState<Record<ConsoleModeKey, number>>({ ...DEFAULT_STAKE })
  useEffect(() => {
    loadConsoleStore().then((s) => setStakes((cur) => ({ ...cur, ...s.stakes, lucky: LUCKY_FIXED_STAKE })))
  }, [])
  const set = useCallback(<K extends keyof Slots>(k: K, v: Slots[K], owner: object) => {
    if (v === null) {
      if (owners.current[k] !== owner) return
      delete owners.current[k]
    } else owners.current[k] = owner
    setSlots((s) => (s[k] === v ? s : { ...s, [k]: v }))
  }, [])
  const setStake = useCallback((m: ConsoleModeKey, v: number) => {
    setStakes((s) => ({ ...s, [m]: v }))
    void patchConsoleStore({ stakes: { [m]: v } })
  }, [])
  const ctx = useMemo<Ctx>(() => ({ set, stakes, setStake }), [set, stakes, setStake])
  return { slots, ctx }
}

export function ConsoleProvider({ value, children }: { value: Ctx; children: ReactNode }) {
  return <ConsoleCtx.Provider value={value}>{children}</ConsoleCtx.Provider>
}

/** True when rendered inside the console screen rect. */
export const useInConsole = () => useContext(ConsoleCtx) !== null

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFn = (...a: any[]) => unknown

function proxify<T extends object>(cfg: T, get: () => T | null): T {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(cfg)) {
    out[k] = typeof v === 'function' ? (...a: unknown[]) => ((get() as Record<string, unknown> | null)?.[k] as AnyFn | undefined)?.(...a) : v
  }
  return out as T
}

function useRegister<K extends keyof Slots>(slot: K, cfg: Slots[K]) {
  const ctx = useContext(ConsoleCtx)
  const ref = useRef(cfg)
  useEffect(() => {
    ref.current = cfg
  })
  const [owner] = useState(() => ({}))
  // Functions drop out of JSON, so the key changes only with labels / flags / values.
  const key = cfg ? JSON.stringify(cfg) + Object.keys(cfg).join() : 'null'
  useEffect(() => {
    ctx?.set(slot, (cfg ? proxify(cfg as object, () => ref.current as object | null) : null) as Slots[K], owner)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, key])
  useEffect(() => () => ctx?.set(slot, null as Slots[K], owner), [ctx, slot, owner])
}

/** Drive the deck PressBar from a screen. No-op outside the console. */
export const useConsolePress = (cfg: PressCfg | null) => useRegister('press', cfg)
/** Drive the lever from a screen. No-op outside the console. */
export const useConsoleLever = (cfg: LeverCfg | null) => useRegister('lever', cfg)
/** Lock lever + stake while signing or while a round is live. */
export const useConsoleLocked = (on: boolean) => useRegister('locked', on ? { on: true } : null)
/** Override the instruction line under the screen (e.g. with the round length). */
export const useConsoleHint = (text: string | null, tone?: 'warn') => useRegister('hint', text ? { text, tone } : null)

/**
 * Stake for a mode: the StakeDial value inside the console (remembered per mode),
 * a local chip state outside it.
 */
export function useConsoleStake(mode: ConsoleModeKey, fallback: number): [number, (v: number) => void] {
  const ctx = useContext(ConsoleCtx)
  const [local, setLocal] = useState(fallback)
  const setCtx = useCallback((v: number) => ctx?.setStake(mode, v), [ctx, mode])
  return ctx ? [ctx.stakes[mode], setCtx] : [local, setLocal]
}
