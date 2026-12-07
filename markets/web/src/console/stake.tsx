import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useAppState } from '../state'

/** Stake chosen on the dial / preset chips, kept per trading token and carried from Markets into Trade. */
interface StakeCtx { stake: number; setStake: (v: number) => void; step: (d: 1 | -1) => void; presets: number[]; editing: boolean; setEditing: (b: boolean) => void }
const Ctx = createContext<StakeCtx | null>(null)
const key = (c: string) => `porps-stake-${c}`

export function StakeProvider({ children }: { children: ReactNode }) {
  const { coll, c } = useAppState()
  const presets = c.stakes
  const read = () => { const v = Number(localStorage.getItem(key(coll))); return v > 0 ? v : presets[1] ?? presets[0] }
  const [stake, setS] = useState(read)
  const [editing, setEditing] = useState(false)
  useEffect(() => { setS(read()) }, [coll])
  const setStake = (v: number) => { const n = Math.max(0, Math.round(v * 10 ** c.dp) / 10 ** c.dp); setS(n); try { localStorage.setItem(key(coll), String(n)) } catch { /* private mode */ } }
  // Dial detent: move to the next / previous preset (from a custom value, to the nearest one in that direction).
  const step = (d: 1 | -1) => {
    const ps = [...presets].sort((a, b) => a - b)
    const next = d > 0 ? ps.find((p) => p > stake + 1e-9) : [...ps].reverse().find((p) => p < stake - 1e-9)
    if (next != null) setStake(next)
  }
  return <Ctx.Provider value={{ stake, setStake, step, presets, editing, setEditing }}>{children}</Ctx.Provider>
}
export const useStake = () => useContext(Ctx)!
