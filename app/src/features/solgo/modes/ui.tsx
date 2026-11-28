import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useConsolePress, useInConsole } from '../../console/console-context'
import { GrainFill } from '../../console/grain'
import { hMedium, hSelect } from './haptic'
import { formatGhs, formatPlay, GHS_NOTICE } from './units'
import { C, F, R } from './tokens'

/** Misregistration plate: a solid offset copy behind the content. */
export function Plate({ children, color = C.inkBlack, style, radius = R.md }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle>; radius?: number }) {
  return (
    <View style={[{ position: 'relative' }, style]}>
      <View style={{ position: 'absolute', top: 4, left: 4, right: -4, bottom: -4, borderRadius: radius, backgroundColor: color }} />
      {children}
    </View>
  )
}

export function Card({ children, style, bg = C.boneWhite }: { children: ReactNode; style?: StyleProp<ViewStyle>; bg?: string }) {
  return <View style={[s.card, { backgroundColor: bg }, style]}>{children}</View>
}

export function Tag({ children, color = C.inkBlack, style }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <Text style={[s.tag, { color }]}>{children}</Text>
    </View>
  )
}

export function Display({ children, size = 30, color = C.inkBlack, style }: { children: ReactNode; size?: number; color?: string; style?: object }) {
  return (
    <Text style={[{ fontFamily: F.display, fontWeight: '900', fontSize: size, lineHeight: size * 0.95, color, textTransform: 'uppercase', fontVariant: ['tabular-nums'] }, style]}>
      {children}
    </Text>
  )
}

/** The one big CTA. Height 76, ink plate under it, label + optional key pill. */
export function PressButton({ label, pill, onPress, disabled, busy, a11y, tone = 'yellow' }: { label: string; pill?: string; onPress: () => void; disabled?: boolean; busy?: boolean; a11y?: string; tone?: 'yellow' | 'bone' }) {
  const locked = disabled || busy
  // Inside the console the deck PressBar is this button (console-spec §5).
  const inConsole = useInConsole()
  useConsolePress({ label: busy ? 'SENDING…' : label, pill: busy ? undefined : pill, disabled: !!disabled, busy: !!busy, a11y, onPress })
  if (inConsole) return null
  return (
    <View style={{ height: 82 }}>
      <View style={[s.btnPlate, { backgroundColor: locked ? 'rgba(26,26,26,0.5)' : C.inkBlack }]} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={a11y ?? label}
        accessibilityState={{ disabled: !!locked, busy: !!busy }}
        disabled={locked}
        onPressIn={hMedium}
        onPress={onPress}
        style={({ pressed }) => [
          s.btnFace,
          { backgroundColor: locked ? C.lilacShadow : tone === 'yellow' ? C.hiVisYellow : C.boneWhite },
          pressed && { transform: [{ translateY: 5 }] },
        ]}
      >
        <GrainFill kind="plastic" radius={R.full} />
        {locked ? null : <View pointerEvents="none" style={s.btnBevel} />}
        {busy ? <ActivityIndicator color={C.inkBlack} /> : null}
        <Text style={[s.btnLabel, locked && { color: 'rgba(249,245,242,0.7)' }]}>{busy ? 'SENDING…' : label}</Text>
        {pill && !busy ? (
          <View style={s.keyPill}>
            <Text style={s.keyPillText}>{pill}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  )
}

export function Pill({ label, onPress, ghost, disabled, small }: { label: string; onPress: () => void; ghost?: boolean; disabled?: boolean; small?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.pill,
        small && { height: 36, paddingHorizontal: 12 },
        ghost ? { backgroundColor: 'transparent', borderColor: C.hiVisYellow, borderWidth: 2.5 } : { backgroundColor: pressed ? C.hiVisYellow : C.boneWhite },
        disabled && { opacity: 0.4 },
      ]}
    >
      {ghost ? null : <GrainFill kind="paper" radius={R.full} />}
      <Text style={[s.pillLabel, small && { fontSize: 12 }, ghost && { color: C.hiVisYellow }]}>{label}</Text>
    </Pressable>
  )
}

export interface ChipItem<T extends string | number> {
  key: T
  label: string
  sub?: string
  disabled?: boolean
}

/** Row of radio chips (stake / leverage / duration). */
export function Chips<T extends string | number>({ items, value, onChange, disabled }: { items: ChipItem<T>[]; value: T; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {items.map((it) => {
        const on = it.key === value
        const off = disabled || it.disabled
        return (
          <Pressable
            key={String(it.key)}
            accessibilityRole="radio"
            accessibilityLabel={it.sub ? `${it.label}, ${it.sub}` : it.label}
            accessibilityState={{ selected: on, disabled: !!off }}
            disabled={off}
            onPress={() => {
              hSelect()
              onChange(it.key)
            }}
            style={{ flex: 1, opacity: off ? 0.4 : 1 }}
          >
            {on ? <View style={s.chipPlate} /> : null}
            <View style={[s.chip, on ? { backgroundColor: C.inkBlack, borderColor: C.inkBlack } : { borderColor: 'rgba(26,26,26,0.25)' }]}>
              <GrainFill kind="rubber" radius={R.full} strength={on ? 0.4 : 0.25} />
              <Text style={[s.chipLabel, on && { color: C.hiVisYellow }]}>{it.label}</Text>
              {it.sub ? <Text style={[s.chipSub, on && { color: C.boneWhite }]}>{it.sub}</Text> : null}
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

export function Segmented<T extends string>({ items, value, onChange, disabled, dark = true }: { items: { key: T; label: string }[]; value: T; onChange: (v: T) => void; disabled?: boolean; dark?: boolean }) {
  return (
    <View style={[s.segTrack, { backgroundColor: dark ? 'rgba(26,26,26,0.2)' : C.paperShade }]}>
      {items.map((it) => {
        const on = it.key === value
        return (
          <Pressable
            key={it.key}
            accessibilityRole="tab"
            accessibilityLabel={it.label}
            accessibilityState={{ selected: on, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => {
              hSelect()
              onChange(it.key)
            }}
            style={[s.segItem, on && { backgroundColor: C.hiVisYellow, borderWidth: 2, borderColor: C.inkBlack }]}
          >
            <Text style={[s.segLabel, { color: on ? C.inkBlack : dark ? C.boneWhite : 'rgba(26,26,26,0.55)' }]}>{it.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export function BalanceChip({ lamports }: { lamports?: bigint | number | null }) {
  return (
    <View style={s.balance}>
      <View style={s.coin}>
        <Text style={{ fontWeight: '900', fontSize: 13, color: C.inkBlack }}>P</Text>
      </View>
      <Text style={{ fontFamily: F.mono, fontWeight: '700', fontSize: 13, color: C.inkBlack, fontVariant: ['tabular-nums'] }}>
        {lamports === undefined || lamports === null ? '—' : formatPlay(lamports)}
      </Text>
    </View>
  )
}

export function TopBar({ title, onBack, balance, titleColor = C.inkBlack, right }: { title: string; onBack?: () => void; balance?: bigint | number | null; titleColor?: string; right?: ReactNode }) {
  // Console: back + balance move to the shell header; the title row keeps an optional control (expiry seg).
  const inConsole = useInConsole()
  if (inConsole)
    return (
      <View style={[s.topBar, { height: undefined, minHeight: 44, marginBottom: 8, gap: 10 }]}>
        <Display size={24} color={titleColor}>
          {title}
        </Display>
        {right ? <View style={{ flex: 1, maxWidth: 200 }}>{right}</View> : null}
      </View>
    )
  return (
    <View style={s.topBar}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={4} onPress={onBack} style={s.back}>
          <Text style={{ fontSize: 22, fontWeight: '900', color: C.inkBlack }}>←</Text>
        </Pressable>
      ) : (
        <View style={{ width: 44 }} />
      )}
      <Display size={24} color={titleColor}>
        {title}
      </Display>
      {balance !== undefined ? <BalanceChip lamports={balance} /> : <View style={{ width: 44 }} />}
    </View>
  )
}

export function NoticeLine({ children, color = 'rgba(26,26,26,0.75)', center }: { children: ReactNode; color?: string; center?: boolean }) {
  return <Text style={[s.notice, { color }, center && { textAlign: 'center' }]}>{children}</Text>
}

/** "≈ GH₵ x" secondary tag; the notice line is rendered once per screen via <GhsNotice/>. */
export function IndicativeAmount({ play, color = C.inkBlack }: { play: number; color?: string }) {
  return <Text style={{ fontFamily: F.mono, fontSize: 11, fontWeight: '700', letterSpacing: 0.9, color }}>{formatGhs(play)}</Text>
}
export const GhsNotice = ({ color }: { color?: string }) => <NoticeLine color={color} center>{GHS_NOTICE}</NoticeLine>

/** Full-screen stage with safe-area padding and a bottom dock for the main action. */
export function Stage({ children, dock, bg = C.duskViolet, scroll = true }: { children: ReactNode; dock?: ReactNode; bg?: string; scroll?: boolean }) {
  const insets = useSafeAreaInsets()
  const inConsole = useInConsole()
  if (inConsole)
    // Inside the screen rect: no safe-area (the shell owns it), dock flows inline (its PressButton goes to the deck).
    return (
      <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 16, flexGrow: 1 }}>
        {children}
        {dock ? <View style={{ marginTop: 10, gap: 8 }}>{dock}</View> : null}
      </ScrollView>
    )
  const Body = scroll ? ScrollView : View
  return (
    <View style={{ flex: 1, backgroundColor: bg, paddingTop: insets.top }}>
      <Body style={{ flex: 1 }} contentContainerStyle={scroll ? { paddingHorizontal: 16, paddingBottom: dock ? 150 : insets.bottom + 24 } : undefined}>
        {scroll ? children : <View style={{ flex: 1, paddingHorizontal: 16 }}>{children}</View>}
      </Body>
      {dock ? <View style={{ position: 'absolute', left: 16, right: 16, bottom: Math.max(insets.bottom, 12) + 18, gap: 10 }}>{dock}</View> : null}
    </View>
  )
}

export function ErrorLine({ error }: { error: unknown }) {
  if (!error) return null
  return <Text style={s.error}>{friendlyError(error)}</Text>
}

/** Map program / wallet errors to short player-facing text. */
export function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e)
  const table: [RegExp, string][] = [
    [/treasury cannot cover/i, 'THE HOUSE POT IS TOO SMALL FOR THIS STAKE. TRY A SMALLER STAKE.'],
    [/leverage not in the allowed/i, 'PICK 2X, 5X, 10X OR 25X.'],
    [/stake outside allowed/i, 'STAKE OUTSIDE THE ALLOWED RANGE.'],
    [/price too stale|StalePrice|stale/i, 'PRICE FEED IS STALE. TRY AGAIN IN A MOMENT.'],
    [/paused/i, 'THE GAME IS PAUSED.'],
    [/declined|rejected|cancel/i, 'CANCELLED IN WALLET.'],
    [/not connected/i, 'CONNECT YOUR WALLET FIRST.'],
    [/insufficient|0x1\b/i, 'NOT ENOUGH DEVNET SOL. TOP UP FROM THE FAUCET.'],
  ]
  for (const [re, msg] of table) if (re.test(raw)) return msg
  return raw.length > 140 ? `${raw.slice(0, 140)}…` : raw
}

const s = StyleSheet.create({
  card: { borderRadius: R.md, borderWidth: 2, borderColor: C.inkBlack, padding: 14 },
  tag: { fontFamily: F.mono, fontSize: 11, fontWeight: '700', letterSpacing: 0.9, textTransform: 'uppercase' },
  btnBevel: { position: 'absolute', left: 18, right: 18, top: 5, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.4)' },
  btnPlate: { position: 'absolute', left: 0, right: 0, top: 6, height: 76, borderRadius: R.full },
  btnFace: { height: 76, borderRadius: R.full, borderWidth: 3, borderColor: C.inkBlack, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  btnLabel: { fontFamily: F.display, fontWeight: '900', fontSize: 30, color: C.inkBlack, textTransform: 'uppercase' },
  keyPill: { backgroundColor: C.inkBlack, borderRadius: R.full, paddingHorizontal: 8, paddingVertical: 5 },
  keyPillText: { fontFamily: F.mono, fontSize: 11, fontWeight: '700', letterSpacing: 0.9, color: C.hiVisYellow },
  pill: { height: 48, borderRadius: R.full, borderWidth: 2, borderColor: C.inkBlack, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  pillLabel: { fontFamily: F.ui, fontSize: 15, fontWeight: '800', letterSpacing: 0.75, color: C.inkBlack, textTransform: 'uppercase' },
  chip: { minHeight: 48, borderRadius: R.full, borderWidth: 2, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  chipPlate: { position: 'absolute', top: 3, left: 3, right: -3, bottom: -3, borderRadius: R.full, backgroundColor: C.magentaPunch },
  chipLabel: { fontFamily: F.mono, fontSize: 14, fontWeight: '700', color: C.inkBlack },
  chipSub: { fontFamily: F.mono, fontSize: 9, fontWeight: '700', color: 'rgba(26,26,26,0.55)', letterSpacing: 0.5 },
  segTrack: { flexDirection: 'row', borderRadius: R.full, borderWidth: 2, borderColor: C.inkBlack, padding: 4, gap: 4 },
  segItem: { flex: 1, height: 40, borderRadius: R.full, alignItems: 'center', justifyContent: 'center' },
  segLabel: { fontFamily: F.mono, fontSize: 13, fontWeight: '700', letterSpacing: 0.8 },
  balance: { height: 40, borderRadius: R.full, borderWidth: 2, borderColor: C.inkBlack, backgroundColor: C.boneWhite, paddingLeft: 6, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  coin: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.hiVisYellow, borderWidth: 2, borderColor: C.inkBlack, alignItems: 'center', justifyContent: 'center' },
  topBar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  back: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: C.inkBlack, backgroundColor: C.boneWhite, alignItems: 'center', justifyContent: 'center' },
  notice: { fontFamily: F.mono, fontSize: 10, letterSpacing: 0.8, textTransform: 'uppercase' },
  error: { fontFamily: F.mono, fontSize: 11, fontWeight: '700', color: C.firecrackerRed, textAlign: 'center', backgroundColor: C.boneWhite, borderRadius: R.md, padding: 8, borderWidth: 2, borderColor: C.inkBlack, overflow: 'hidden' },
})
