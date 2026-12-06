/**
 * System states: skeleton, banners, bottom sheets, empty bets.
 *
 * Arcade-sketchpad treatment: sheets are Paper White cards with a hairline handle and a light scrim; banners are
 * rounded cards (Highlighter for offline, Cloud Mist for paused); every action is a pill. Presentational only.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Animated, Easing, Linking, Modal, Pressable, Text, View } from 'react-native'

/** Skeleton block: a slow pulse on the recessed surface. No spinners anywhere in the app. */
export function Skeleton({ className = '' }: { className?: string }) {
  const [v] = useState(() => new Animated.Value(0.55))
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.55, duration: 700, easing: Easing.linear, useNativeDriver: true }),
      ]),
    )
    a.start()
    return () => a.stop()
  }, [v])
  return <Animated.View className={`rounded-2xl bg-lcd-panel2 ${className}`} style={{ opacity: v }} />
}

/** Banners. warn = offline/live-issue (Highlighter), ink = paused / informational (Cloud Mist). */
export function Banner({
  tone,
  text,
  action,
  onAction,
}: {
  tone: 'warn' | 'ink'
  text: string
  action?: string
  onAction?: () => void
}) {
  const warn = tone === 'warn'
  return (
    <View
      accessibilityRole="alert"
      className={`mb-4 w-full max-w-sm flex-row items-center justify-between gap-2 rounded-[18px] px-4 py-3 ${
        warn ? 'bg-lcd-yellow' : 'bg-lcd-mint'
      }`}
    >
      <Text className={`flex-1 font-body text-[12px] leading-snug ${warn ? 'text-lcd-ink' : 'text-lcd-text'}`}>
        {text}
      </Text>
      {action ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          className="rounded-full bg-lcd-text px-3 py-1.5 active:opacity-80"
        >
          <Text className="font-mono text-[11px] text-lcd-panel">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

/** Bottom sheet: a Paper White card over a light scrim, hairline grab handle. */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 bg-black/35" onPress={onClose} accessibilityLabel="Close" />
      <View className="relative">
        <View className="rounded-t-[32px] bg-lcd-panel px-6 pb-10 pt-3">
          <View className="mb-5 h-1.5 w-12 self-center rounded-full bg-lcd-line" />
          {children}
        </View>
      </View>
    </Modal>
  )
}

/**
 * Sheet action. The primary is the Highlighter pill (Carbon text), the rest are Carbon-outlined ghost pills — the
 * same pair logic as every other decisive moment.
 */
function SheetButton({ label, onPress, primary = false }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`mt-3 h-14 items-center justify-center rounded-full active:opacity-80 ${
        primary ? 'bg-lcd-yellow' : 'border-[1.5px] border-lcd-text'
      }`}
    >
      <Text className={`font-ui text-[16px] ${primary ? 'text-lcd-ink' : 'text-lcd-text'}`}>{label}</Text>
    </Pressable>
  )
}

/** S3: wallet didn't connect. */
export function WalletRejectedSheet({
  visible,
  onRetry,
  onClose,
}: {
  visible: boolean
  onRetry: () => void
  onClose: () => void
}) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text className="font-display text-[30px] leading-[1.05] text-lcd-text">Wallet didn&apos;t connect</Text>
      <View className="mt-2 self-start rounded-full bg-lcd-panel2 px-3 py-1">
        <Text className="font-mono text-[10px] uppercase tracking-[0.08em] text-lcd-dim">Nothing was signed</Text>
      </View>
      <View className="mt-5 gap-2">
        <View className="flex-row gap-3">
          <Text className="font-display text-[20px] leading-none text-lcd-yellow">1</Text>
          <Text className="flex-1 font-body text-[15px] leading-snug text-lcd-text">
            Approve PORPS in your wallet (Seed Vault on Seeker).
          </Text>
        </View>
        <View className="flex-row gap-3">
          <Text className="font-display text-[20px] leading-none text-lcd-yellow">2</Text>
          <Text className="flex-1 font-body text-[15px] leading-snug text-lcd-text">
            Set the wallet network to Devnet.
          </Text>
        </View>
      </View>
      <SheetButton label="Try again" primary onPress={onRetry} />
      <Pressable
        onPress={() => Linking.openURL('https://solanamobile.com/wallets')}
        accessibilityRole="link"
        className="mt-4 items-center"
      >
        <Text className="font-body text-[13px] text-lcd-dim underline">I don&apos;t have a wallet</Text>
      </Pressable>
    </Sheet>
  )
}

/** S4: tx failed. */
export function TxFailedSheet({
  visible,
  title,
  detail,
  raw,
  needsFunds,
  onRetry,
  onClose,
}: {
  visible: boolean
  title: string
  detail: string
  raw: string
  needsFunds: boolean
  onRetry: () => void
  onClose: () => void
}) {
  const [showRaw, setShowRaw] = useState(false)
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text className="font-display text-[30px] leading-[1.05] text-lcd-text">Call didn&apos;t go through</Text>
      <View className="mt-2 self-start rounded-full bg-lcd-red px-3 py-1">
        <Text className="font-mono text-[10px] uppercase tracking-[0.08em] text-white">Tx failed · nothing taken</Text>
      </View>
      <Text className="mt-5 font-ui text-[17px] text-lcd-text">{title}</Text>
      <Text className="mt-1 font-body text-[14px] leading-snug text-lcd-dim">{detail}</Text>
      {needsFunds ? (
        <SheetButton label="Top up from faucet" primary onPress={() => Linking.openURL('https://faucet.solana.com')} />
      ) : null}
      <SheetButton label="Try again at live price" primary={!needsFunds} onPress={onRetry} />
      <Text className="mt-2 text-center font-body text-[11px] text-lcd-dim">The price may have moved.</Text>
      <Pressable onPress={() => setShowRaw((s) => !s)} className="mt-3">
        <Text className="font-mono text-[11px] text-lcd-dim">{showRaw ? '▾' : '▸'} Details</Text>
      </Pressable>
      {showRaw ? <Text className="mt-1 font-mono text-[10px] text-lcd-dim">{raw}</Text> : null}
    </Sheet>
  )
}

/** S6: no calls yet. */
export function EmptyBets({ onCta }: { onCta?: () => void }) {
  return (
    <View className="items-center py-6">
      <View className="h-16 w-16 items-center justify-center rounded-[20px] bg-lcd-mint">
        <Text className="font-display text-[30px] leading-none text-lcd-text">▲</Text>
      </View>
      <Text className="mt-3 font-display text-[24px] leading-none text-lcd-text">No calls yet</Text>
      <Text className="mt-1 font-body text-[12px] text-lcd-dim">Your settled rounds land here.</Text>
      {onCta ? (
        <Pressable
          onPress={onCta}
          accessibilityRole="button"
          className="mt-4 rounded-full bg-lcd-yellow px-5 py-2.5 active:opacity-80"
        >
          <Text className="font-mono text-[12px] text-lcd-ink">Make a 60s call</Text>
        </Pressable>
      ) : null}
    </View>
  )
}
