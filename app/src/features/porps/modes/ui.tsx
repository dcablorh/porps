import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useConsolePress, useInConsole } from '../../console/console-context'
import { hMedium, hSelect } from './haptic'
import { formatGhs, formatPlay, GHS_NOTICE } from './units'
import { F, L, R } from './tokens'
import { CARD_SHADOW, liveStyles } from '../../theme/pop-theme'

/**
 * The shared screen kit for every mode screen — "arcade sketchpad" (docs/design/porps-arcade-sketchpad.md).
 *
 * Cards are Paper White with a soft cool shadow and no outline. Anything you press is a pill: Highlighter Yellow for
 * the decisive action, Carbon for the companion, recessed paper for everything else. Numbers use Jersey 10.
 */

/** Kept as a plain wrapper so callers don't change; the offset misregistration plate is gone. */
export function Plate({ children, style }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle>; radius?: number }) {
  return <View style={[{ position: 'relative' }, style]}>{children}</View>
}

export function Card({ children, style, bg = L.panel }: { children: ReactNode; style?: StyleProp<ViewStyle>; bg?: string }) {
  // A wash bg (Cloud Mist / Peach / Highlighter) is flat; only Paper White cards carry the shadow.
  const flat = bg !== L.panel
  return <View style={[s.card, { backgroundColor: bg }, flat ? null : CARD_SHADOW, style]}>{children}</View>
}

export function Tag({ children, color = L.dim, style }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <Text style={[s.tag, { color }]}>{children}</Text>
    </View>
  )
}

export function Display({ children, size = 30, color = L.text, style }: { children: ReactNode; size?: number; color?: string; style?: object }) {
  return (
    <Text
      style={[
        { fontFamily: F.display, fontSize: size, lineHeight: size * 1.0, color, textTransform: 'uppercase', fontVariant: ['tabular-nums'] },
        style,
      ]}
    >
      {children}
    </Text>
  )
}

/**
 * The one big CTA outside the console: the Highlighter Yellow pill. Inside the console the deck PressBar is this
 * button, so it renders nothing there.
 */
export function PressButton({
  label,
  pill,
  onPress,
  disabled,
  busy,
  a11y,
  tone = 'yellow',
}: {
  label: string
  pill?: string
  onPress: () => void
  disabled?: boolean
  busy?: boolean
  a11y?: string
  tone?: 'yellow' | 'bone'
}) {
  const locked = disabled || busy
  const inConsole = useInConsole()
  useConsolePress({ label: busy ? 'SENDING…' : label, pill: busy ? undefined : pill, disabled: !!disabled, busy: !!busy, a11y, onPress })
  if (inConsole) return null
  const ghost = tone === 'bone'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ disabled: !!locked, busy: !!busy }}
      disabled={locked}
      onPressIn={hMedium}
      onPress={onPress}
      style={({ pressed }) => [
        s.btnFace,
        locked
          ? { backgroundColor: L.panel2 }
          : ghost
            ? { borderWidth: 1.5, borderColor: L.text }
            : { backgroundColor: L.brand },
        pressed && !locked && { opacity: 0.85 },
      ]}
    >
      {busy ? <ActivityIndicator color={L.dim} /> : null}
      <Text style={[s.btnLabel, locked ? { color: L.dim } : ghost ? { color: L.text } : null]}>{busy ? 'SENDING…' : label}</Text>
      {pill && !busy ? (
        <View style={s.keyPill}>
          <Text style={s.keyPillText}>{pill}</Text>
        </View>
      ) : null}
    </Pressable>
  )
}

/** Secondary pill: Carbon outline. `ghost` is the quiet text-only variant. */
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
        small && { height: 36, paddingHorizontal: 14 },
        ghost ? null : { borderWidth: 1.5, borderColor: L.text },
        pressed && !ghost && { backgroundColor: L.panel2 },
        disabled && { opacity: 0.4 },
      ]}
    >
      <Text style={[s.pillLabel, small && { fontSize: 12 }, ghost && { color: L.dim }]}>{label}</Text>
    </Pressable>
  )
}

export interface ChipItem<T extends string | number> {
  key: T
  label: string
  sub?: string
  disabled?: boolean
}

/** Row of radio chips (stake / leverage / duration). The selected one is a Highlighter fill, not an outline. */
export function Chips<T extends string | number>({
  items,
  value,
  onChange,
  disabled,
}: {
  items: ChipItem<T>[]
  value: T
  onChange: (v: T) => void
  disabled?: boolean
}) {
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
            <View style={[s.chip, { backgroundColor: on ? L.brand : L.panel2 }]}>
              <Text style={[s.chipLabel, on && { color: L.onBrand }]}>{it.label}</Text>
              {it.sub ? <Text style={[s.chipSub, on && { color: L.onBrand }]}>{it.sub}</Text> : null}
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

export function Segmented<T extends string>({
  items,
  value,
  onChange,
  disabled,
  dark = true,
}: {
  items: { key: T; label: string }[]
  value: T
  onChange: (v: T) => void
  disabled?: boolean
  dark?: boolean
}) {
  return (
    <View style={[s.segTrack, { backgroundColor: dark ? L.panel2 : L.panel }]}>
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
            style={[s.segItem, on && { backgroundColor: L.brand }]}
          >
            <Text style={[s.segLabel, { color: on ? L.onBrand : L.text }]}>{it.label}</Text>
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
        <Text style={{ fontFamily: F.mono, fontSize: 11, color: L.ink }}>P</Text>
      </View>
      <Text style={{ fontFamily: F.display, fontSize: 20, lineHeight: 22, color: L.text, fontVariant: ['tabular-nums'] }}>
        {lamports === undefined || lamports === null ? '—' : formatPlay(lamports)}
      </Text>
    </View>
  )
}

export function TopBar({
  title,
  onBack,
  balance,
  titleColor = L.text,
  right,
}: {
  title: string
  onBack?: () => void
  balance?: bigint | number | null
  titleColor?: string
  right?: ReactNode
}) {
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
          <Text style={{ fontFamily: F.mono, fontSize: 20, color: L.text }}>←</Text>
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

export function NoticeLine({ children, color = L.dim, center }: { children: ReactNode; color?: string; center?: boolean }) {
  return <Text style={[s.notice, { color }, center && { textAlign: 'center' }]}>{children}</Text>
}

/** "≈ GH₵ x" secondary tag; the notice line is rendered once per screen via <GhsNotice/>. */
export function IndicativeAmount({ play, color = L.text }: { play: number; color?: string }) {
  return <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 0.9, color }}>{formatGhs(play)}</Text>
}
export const GhsNotice = ({ color }: { color?: string }) => (
  <NoticeLine color={color} center>
    {GHS_NOTICE}
  </NoticeLine>
)

/** Full-screen stage with safe-area padding and a bottom dock for the main action. */
export function Stage({ children, dock, bg = L.screen, scroll = true }: { children: ReactNode; dock?: ReactNode; bg?: string; scroll?: boolean }) {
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

const s = liveStyles(() =>
  StyleSheet.create({
    card: { borderRadius: R.card, padding: 16 },
    tag: { fontFamily: F.mono, fontSize: 10, letterSpacing: 0.9, textTransform: 'uppercase' },
    btnFace: {
      height: 64,
      borderRadius: R.full,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    },
    btnLabel: { fontFamily: F.ui, fontSize: 17, color: L.onBrand, letterSpacing: 0.2 },
    keyPill: { backgroundColor: L.text, borderRadius: R.full, paddingHorizontal: 10, paddingVertical: 3 },
    keyPillText: { fontFamily: F.mono, fontSize: 10, letterSpacing: 0.6, color: L.panel, textTransform: 'uppercase' },
    pill: { height: 48, borderRadius: R.full, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
    pillLabel: { fontFamily: F.mono, fontSize: 13, letterSpacing: 0.4, color: L.text },
    chip: { minHeight: 50, borderRadius: R.full, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
    chipLabel: { fontFamily: F.display, fontSize: 19, lineHeight: 21, color: L.text },
    chipSub: { fontFamily: F.body, fontSize: 9, letterSpacing: 0.3, color: L.dim },
    segTrack: { flexDirection: 'row', borderRadius: R.full, padding: 3, gap: 3 },
    segItem: { flex: 1, height: 40, borderRadius: R.full, alignItems: 'center', justifyContent: 'center' },
    segLabel: { fontFamily: F.mono, fontSize: 12, letterSpacing: 0.4 },
    balance: {
      height: 40,
      borderRadius: R.full,
      backgroundColor: L.panel,
      paddingLeft: 5,
      paddingRight: 14,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      ...CARD_SHADOW,
    },
    coin: { width: 26, height: 26, borderRadius: 13, backgroundColor: L.yellow, alignItems: 'center', justifyContent: 'center' },
    topBar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
    back: { width: 44, height: 44, borderRadius: 22, backgroundColor: L.panel, alignItems: 'center', justifyContent: 'center', ...CARD_SHADOW },
    notice: { fontFamily: F.body, fontSize: 9.5, letterSpacing: 0.4, textTransform: 'uppercase' },
    error: {
      fontFamily: F.mono,
      fontSize: 11,
      color: L.red,
      textAlign: 'center',
      backgroundColor: L.panel,
      borderRadius: R.md,
      padding: 10,
      overflow: 'hidden',
    },
  }),
)
