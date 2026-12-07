import { useEffect, useRef, type ReactNode } from 'react'
import { useAppState } from '../state'
import { Ico, num } from '../ui'
import { go } from '../router'
import { useStake } from './stake'

export interface KeySpec { onPress?: () => void; picked?: boolean; disabled?: boolean; sub?: ReactNode; label?: string }
export interface TradeSpec { label: ReactNode; onPress?: () => void; disabled?: boolean; busy?: boolean; claim?: boolean }

/** The orange handheld: LCD (children) + notch hint + TRADE, and the deck with UP, DOWN, MENU, HOME, stake readout and dial. */
export function Device({ children, hint, sub, up, down, trade, dialDisabled, menuOpen, onMenu, onReadout }: {
  children: ReactNode; hint: ReactNode; sub?: ReactNode; up: KeySpec; down: KeySpec; trade: TradeSpec; dialDisabled?: boolean; menuOpen?: boolean; onMenu: () => void; onReadout?: () => void
}) {
  const { c } = useAppState()
  const { stake, step, setEditing } = useStake()
  const dial = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; acc: number } | null>(null)
  const dialOff = !!dialDisabled
  const stepRef = useRef(step); stepRef.current = step

  // Mouse wheel over the dial steps the stake.
  useEffect(() => {
    const el = dial.current
    if (!el) return
    const onWheel = (e: WheelEvent) => { if (dialOff) return; e.preventDefault(); stepRef.current(e.deltaY < 0 ? 1 : -1) }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [dialOff])

  // Keyboard: [ ] step the stake anywhere on console routes.
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      if (dialOff) return
      if (e.key === ']') stepRef.current(1)
      if (e.key === '[') stepRef.current(-1)
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [dialOff])

  const onPointerDown = (e: React.PointerEvent) => { if (dialOff) return; drag.current = { y: e.clientY, acc: 0 }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || dialOff) return
    d.acc += d.y - e.clientY
    d.y = e.clientY
    while (d.acc >= 28) { stepRef.current(1); d.acc -= 28 }
    while (d.acc <= -28) { stepRef.current(-1); d.acc += 28 }
  }
  const onPointerUp = () => { drag.current = null }
  const dialIdx = Math.max(0, [...c.stakes].sort((a, b) => a - b).findIndex((p) => p >= stake - 1e-9))

  const key = (side: 'up' | 'down', k: KeySpec) => (
    <div className={`con-well con-keywell con-${side}`}>
      <button className={`ckey ${side} ${k.picked ? 'on' : ''}`} aria-pressed={!!k.picked} aria-label={k.label || (side === 'up' ? 'Up' : 'Down')} disabled={k.disabled} onClick={() => !k.disabled && k.onPress?.()}>
        <span className="led" /><Ico n={side} s={20} c={side === 'up' ? '#06200f' : '#f2fff7'} /><span>{side === 'up' ? 'Up' : 'Down'}</span><span className="px">{k.sub}</span>
      </button>
    </div>
  )

  return (
    <div className="console">
      <div className="con-body">
        <i className="con-screw tl" /><i className="con-screw tr" /><i className="con-screw bl" /><i className="con-screw br" />
        <div className="con-rim">PORPS</div>
        <div className="con-screen"><div className="con-lcd">{children}</div></div>
        <div className="con-row1">
          <div className="con-notch"><div className="con-hint">{hint}</div>{sub ? <div className="con-sub">{sub}</div> : null}</div>
          <div className="con-well con-tradewell">
            <button className={`con-trade ${trade.busy ? 'busy' : ''} ${trade.disabled ? 'off' : ''} ${trade.claim ? 'claim' : ''}`} disabled={trade.disabled && !trade.busy} onClick={() => !trade.disabled && !trade.busy && trade.onPress?.()}>
              {trade.busy ? <span className="col" style={{ alignItems: 'center', gap: 4 }}><span className="con-spin" /><small>SIGNING</small></span> : trade.label}
            </button>
          </div>
        </div>
        <div className="con-deck">
          {key('up', up)}
          {key('down', down)}
          <div className="con-dialwell">
            <div className="con-dialcap"><span><Ico n="up" s={8} c="#f1c38f" /></span><span>STAKE</span></div>
            <div ref={dial} className="con-dial" role="slider" tabIndex={dialOff ? -1 : 0} aria-label="Stake" aria-disabled={dialOff} aria-valuenow={stake} aria-valuetext={`${stake} ${c.sym}`}
              style={{ ['--con-dial-y' as string]: `${dialIdx * 14}px`, touchAction: 'none' }}
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
              onKeyDown={(e) => { if (dialOff) return; if (e.key === 'ArrowUp') { e.preventDefault(); step(1) } if (e.key === 'ArrowDown') { e.preventDefault(); step(-1) } }} />
            <div className="con-dialcap"><span><Ico n="down" s={8} c="#f1c38f" /></span><span /></div>
          </div>
          <div className="con-sys">
            <div className="con-pillcol"><button className={`con-pill ${menuOpen ? 'on' : ''}`} aria-label="Menu" onClick={onMenu} /><span className="con-engrave">Menu</span></div>
            <div className="con-pillcol"><button className="con-pill" aria-label="Home" onClick={() => go('/')} /><span className="con-engrave">Home</span></div>
            <div className="con-readout" role="button" tabIndex={dialOff ? -1 : 0} title="Tap to type a custom stake" style={{ cursor: dialOff ? 'default' : 'pointer' }}
              onClick={() => { if (!dialOff) { onReadout?.(); setEditing(true) } }}>
              <div><small>{c.sym}</small><b>{num(stake, c.key === 'sol' ? (stake < 1 ? 2 : 2) : 0)}</b></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
