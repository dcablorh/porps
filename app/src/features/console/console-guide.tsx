/**
 * Discoverability layer for the console (Royale's v3 feedback: "finding some buttons or understanding what
 * they do is difficult"):
 *  - DeckCaptions: tiny engraved words under the controls that only had a glyph (MENU, SOUND, UP / DOWN LEVER).
 *  - HintStrip: one plain-words instruction line + the stake in SOL (GH₵ placeholder) + a ? HELP key.
 *  - ControlTip: the long-press tooltip bubble.
 *  - CoachTour: the 5-step first-run tour (shown once; HELP replays it).
 *  - HelpSheet: "How to play" for the current mode.
 * All overlays live in the host; nothing here touches bet logic.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Sheet } from '../solgo/ui/solgo-ui-states'
import { F, L, R } from '../solgo/modes/tokens'
import { liveStyles, POP } from '../theme/pop-theme'
import { HOW_TO_PLAY, TOUR_STEPS, type TourStep } from './console-help'
import type { ConsoleGeometry } from './console-geometry'
import type { ConsoleModeKey } from './console-modes'


/* ------------------------------------------------------------------ captions */

export function DeckCaptions({ g }: { g: ConsoleGeometry }) {
  const cap = (text: string, cx: number, top: number, w = 80) => (
    <Text key={text} pointerEvents="none" style={[s.caption, { left: cx - w / 2, top, width: w }]}>
      {text}
    </Text>
  )
  // Above the round keys: below them the body bevel crosses the text.
  const keyTop = g.menuKey.cy - g.menuKey.r - 12
  return (
    <>
      {cap('UP / DOWN LEVER', g.lever.cx, g.lever.slotY + g.lever.slotH + 2, 110)}
      {cap('MENU', g.menuKey.cx, keyTop, 56)}
      {cap('SOUND', g.soundKey.cx, keyTop, 56)}
    </>
  )
}

/* ---------------------------------------------------------------- hint strip */

export function HintStrip({ text, warn, stake, onHelp }: { text: string; warn?: boolean; stake: string; onHelp: () => void }) {
  return (
    <View style={s.strip} testID="console-hint">
      <Text style={[s.hint, warn && { color: L.red }]} numberOfLines={2} accessibilityLiveRegion="polite">
        {warn ? `⚠ ${text}` : text}
      </Text>
      <View style={s.stripRow}>
        <Text style={s.stake} numberOfLines={1}>
          {stake}
        </Text>
        <Pressable onPress={onHelp} hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Help: how to play and replay the tour" testID="console-help" style={s.help}>
          <Text style={s.helpText}>? HELP</Text>
        </Pressable>
      </View>
    </View>
  )
}

/* -------------------------------------------------------------- control tip */

export interface TipState {
  text: string
  /** Anchor point (top-centre of the control) in device coordinates. */
  x: number
  y: number
}

export function ControlTip({ tip, W, H }: { tip: TipState | null; W: number; H: number }) {
  if (!tip) return null
  const w = Math.min(280, W - 24)
  const left = Math.max(12, Math.min(W - w - 12, tip.x - w / 2))
  // Controls in the top third (the session pill) get the bubble below them instead of above.
  const below = tip.y < H * 0.3
  const arrowLeft = Math.max(10, Math.min(w - 22, tip.x - left - 6))
  return (
    <View pointerEvents="none" testID="console-tip" style={[s.tip, { position: 'absolute', left, width: w }, below ? { top: tip.y + 14 } : { bottom: H - tip.y + 12 }]}>
      <Text style={s.tipText}>{tip.text}</Text>
      <View style={[s.tipArrow, below ? { top: -7, transform: [{ rotate: '225deg' }] } : null, { left: arrowLeft }]} />
    </View>
  )
}

/* ---------------------------------------------------------------- the tour */

const TOUR_KEY = 'solgo.console.tour.v1'

/** null while loading; true once the tour was finished or skipped (stored on the device). */
export function useTourSeen(): [boolean | null, (v: boolean) => void] {
  const [seen, setSeen] = useState<boolean | null>(null)
  useEffect(() => {
    AsyncStorage.getItem(TOUR_KEY)
      .then((v) => setSeen(v === '1'))
      .catch(() => setSeen(true))
  }, [])
  const set = useCallback((v: boolean) => {
    setSeen(v)
    void AsyncStorage.setItem(TOUR_KEY, v ? '1' : '0').catch(() => undefined)
  }, [])
  return [seen, set]
}

function targetRect(g: ConsoleGeometry, t: TourStep['target']) {
  const pad = 6
  switch (t) {
    case 'mode':
    case 'stake': {
      const c = t === 'mode' ? g.mode : g.stake
      return { x: c.cx - 56, y: c.cy - 56, w: 112, h: 112, r: 56 }
    }
    case 'lever':
      return { x: g.lever.cx - 34, y: g.lever.slotY - pad, w: 68, h: g.lever.slotH + 2 * pad + 12, r: 22 }
    case 'press':
      return { x: g.press.x - pad, y: g.press.y - pad, w: g.press.w + 2 * pad, h: g.press.h + g.press.depth + 2 * pad, r: 32 }
    case 'menu':
      return { x: g.menuKey.cx - 32, y: g.menuKey.cy - 32, w: 64, h: 64 + 12, r: 32 }
  }
}

export function CoachTour({ g, step, onNext, onSkip }: { g: ConsoleGeometry; step: number; onNext: () => void; onSkip: () => void }) {
  const st = TOUR_STEPS[step]
  if (!st) return null
  const r = targetRect(g, st.target)
  const last = step === TOUR_STEPS.length - 1
  const veil = 'rgba(26,26,26,0.74)'
  const bubbleW = g.W - 32
  const bubbleBottom = g.H - r.y + 14 // bubble sits above the target
  const arrowX = Math.max(24, Math.min(bubbleW - 24, r.x + r.w / 2 - 16))
  return (
    <View style={StyleSheet.absoluteFill} testID="console-tour">
      {/* veil with a cut-out around the target (blocks every touch while the tour is up) */}
      <Pressable style={[s.abs, { left: 0, top: 0, width: g.W, height: r.y, backgroundColor: veil }]} />
      <Pressable style={[s.abs, { left: 0, top: r.y + r.h, width: g.W, height: g.H - r.y - r.h, backgroundColor: veil }]} />
      <Pressable style={[s.abs, { left: 0, top: r.y, width: r.x, height: r.h, backgroundColor: veil }]} />
      <Pressable style={[s.abs, { left: r.x + r.w, top: r.y, width: g.W - r.x - r.w, height: r.h, backgroundColor: veil }]} />
      <Pressable style={[s.abs, { left: r.x, top: r.y, width: r.w, height: r.h }]} />
      <View pointerEvents="none" style={[s.abs, { left: r.x - 3, top: r.y - 3, width: r.w + 6, height: r.h + 6, borderRadius: r.r + 3, borderWidth: 3, borderColor: POP.pink }]} />
      <View style={[s.bubble, { left: 16, width: bubbleW, bottom: bubbleBottom }]} accessibilityViewIsModal accessibilityLiveRegion="polite">
        <Text style={s.tourStep}>{`${st.title}   ${step + 1}/${TOUR_STEPS.length}`}</Text>
        <Text style={s.tourBody}>{st.body}</Text>
        <View style={s.tourRow}>
          <Pressable onPress={onSkip} accessibilityRole="button" accessibilityLabel="Skip the tour" testID="tour-skip" style={s.skip}>
            <Text style={s.skipText}>SKIP</Text>
          </Pressable>
          <Pressable onPress={onNext} accessibilityRole="button" accessibilityLabel={last ? 'Finish the tour' : 'Next tip'} testID="tour-next" style={s.next}>
            <Text style={s.nextText}>{last ? "GOT IT · LET'S PLAY" : 'NEXT →'}</Text>
          </Pressable>
        </View>
        <View style={[s.bubbleArrow, { left: arrowX }]} />
      </View>
    </View>
  )
}

/* ------------------------------------------------------------- help sheet */

export function HelpSheet({ mode, visible, onClose, onReplay }: { mode: ConsoleModeKey; visible: boolean; onClose: () => void; onReplay: () => void }) {
  const h = HOW_TO_PLAY[mode]
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text style={s.sheetKicker}>HOW TO PLAY</Text>
      <Text style={s.sheetTitle}>{h.title}</Text>
      {h.steps.map((t, i) => (
        <View key={t} style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <View style={s.num}>
            <Text style={s.numText}>{i + 1}</Text>
          </View>
          <Text style={s.sheetStep}>{t}</Text>
        </View>
      ))}
      <Text style={[s.sheetStep, { marginTop: 14 }]}>Start a session to sign once and trade without popups. It begins after you connect, or from Menu → Settings.</Text>
      <Text style={[s.sheetStep, { marginTop: 8, opacity: 0.75 }]}>Tip: long-press any key, dial, the lever or the session pill to see what it does.</Text>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        <Pressable onPress={onReplay} accessibilityRole="button" testID="help-replay" style={[s.sheetBtn, { backgroundColor: L.panel }]}>
          <Text style={s.sheetBtnText}>REPLAY TOUR</Text>
        </Pressable>
        <Pressable onPress={onClose} accessibilityRole="button" style={[s.sheetBtn, { backgroundColor: L.brand }]}>
          <Text style={[s.sheetBtnText, { color: L.onBrand }]}>GOT IT</Text>
        </Pressable>
      </View>
    </Sheet>
  )
}

/** Pop Trade styles, rebuilt when the theme changes. Primary actions are brand pills with the hard press edge. */
const s = liveStyles(() =>
  StyleSheet.create({
    abs: { position: 'absolute' },
    caption: { position: 'absolute', textAlign: 'center', fontFamily: F.mono, fontSize: 9, letterSpacing: 0.4, color: POP.inkMuted },
    strip: { backgroundColor: L.panel2, borderTopWidth: 2, borderColor: L.line, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 6, gap: 4 },
    hint: { fontFamily: F.body, fontSize: 12, lineHeight: 15, color: L.text },
    stake: { flex: 1, fontFamily: F.mono, fontSize: 10.5, letterSpacing: 0.3, color: L.dim },
    help: { backgroundColor: L.brand, borderRadius: R.full, borderWidth: 2, borderColor: L.line, paddingHorizontal: 10, height: 26, justifyContent: 'center' },
    helpText: { fontFamily: F.mono, fontSize: 11, color: L.onBrand, letterSpacing: 0.4 },
    tip: { backgroundColor: L.panel, borderRadius: R.md, borderWidth: 2, borderColor: L.line, paddingHorizontal: 14, paddingVertical: 10 },
    tipText: { fontFamily: F.body, fontSize: 13, lineHeight: 18, color: L.text },
    tipArrow: { position: 'absolute', bottom: -7, width: 12, height: 12, backgroundColor: L.panel, borderRightWidth: 2, borderBottomWidth: 2, borderColor: L.line, transform: [{ rotate: '45deg' }] },
    bubble: { position: 'absolute', backgroundColor: L.panel, borderRadius: 28, borderWidth: 2, borderColor: L.line, padding: 18 },
    bubbleArrow: { position: 'absolute', bottom: -9, width: 16, height: 16, backgroundColor: L.panel, borderRightWidth: 2, borderBottomWidth: 2, borderColor: L.line, transform: [{ rotate: '45deg' }] },
    tourStep: { fontFamily: F.mono, fontSize: 11, letterSpacing: 0.6, color: L.brand, textTransform: 'uppercase' },
    tourBody: { marginTop: 6, fontFamily: F.body, fontSize: 17, lineHeight: 23, color: L.text },
    tourRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
    skipText: { fontFamily: F.mono, fontSize: 13, color: L.text, textDecorationLine: 'underline' },
    next: { height: 46, paddingHorizontal: 20, borderRadius: R.full, borderWidth: 2, borderColor: L.line, borderBottomWidth: 5, borderBottomColor: POP.press, backgroundColor: L.brand, justifyContent: 'center' },
    nextText: { fontFamily: F.mono, fontSize: 14, letterSpacing: 0.6, color: L.onBrand, textTransform: 'uppercase' },
    sheetKicker: { fontFamily: F.mono, fontSize: 11, letterSpacing: 0.6, color: L.dim, textTransform: 'uppercase' },
    sheetTitle: { fontFamily: F.display, fontSize: 30, lineHeight: 32, color: L.text, marginTop: 4 },
    num: { width: 28, height: 28, borderRadius: 14, backgroundColor: L.yellow, borderWidth: 2, borderColor: L.line, alignItems: 'center', justifyContent: 'center' },
    numText: { fontFamily: F.mono, fontSize: 12, color: L.ink },
    sheetStep: { flex: 1, fontFamily: F.body, fontSize: 15, lineHeight: 21, color: L.text },
    sheetBtn: { flex: 1, height: 52, borderRadius: R.full, borderWidth: 2, borderColor: L.line, borderBottomWidth: 5, borderBottomColor: POP.press, alignItems: 'center', justifyContent: 'center' },
    sheetBtnText: { fontFamily: F.mono, fontSize: 15, letterSpacing: 0.6, color: L.text, textTransform: 'uppercase' },
    stripRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    skip: { height: 44, minWidth: 64, justifyContent: 'center', paddingHorizontal: 8 },
  }),
)
