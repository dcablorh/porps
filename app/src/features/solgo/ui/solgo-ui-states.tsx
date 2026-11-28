/**
 * System states (spec §25, frames S1–S6): skeleton, banners, bottom sheets,
 * empty bets. Presentational only.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Animated, Easing, Linking, Modal, Pressable, Text, View } from 'react-native'

/** S1: shimmer skeleton block (ink 10→18%, 1.4s). No spinners. */
export function Skeleton({ className = '' }: { className?: string }) {
  const [v] = useState(() => new Animated.Value(0.1))
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 0.18, duration: 700, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.1, duration: 700, easing: Easing.linear, useNativeDriver: true }),
      ]),
    )
    a.start()
    return () => a.stop()
  }, [v])
  return <Animated.View className={`rounded-md bg-ink-black ${className}`} style={{ opacity: v }} />
}

/** S2 / S5 banners. warn = buttery (offline), ink = paused. */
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
  return (
    <View
      accessibilityRole="alert"
      className={`mb-4 w-full max-w-sm flex-row items-center justify-between rounded-md border-2 border-ink-black px-3 py-2.5 ${
        tone === 'warn' ? 'bg-buttery-yellow' : 'bg-ink-black'
      }`}
    >
      <Text
        className={`flex-1 font-mono text-[12px] font-bold tracking-[0.04em] ${tone === 'warn' ? 'text-ink-black' : 'text-bone-white'}`}
      >
        {text}
      </Text>
      {action ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          className="ml-2 rounded-full border-2 border-ink-black bg-bone-white px-3 py-1"
        >
          <Text className="font-mono text-[11px] font-bold text-ink-black">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

/** Bottom sheet with a magenta top plate and an ink/55% scrim. */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 bg-ink-black/55" onPress={onClose} accessibilityLabel="Close" />
      <View className="relative">
        <View className="absolute inset-x-0 -top-1.5 h-4 rounded-t-xl bg-magenta-punch" />
        <View className="rounded-t-xl border-t-2 border-ink-black bg-bone-white px-5 pb-10 pt-5">{children}</View>
      </View>
    </Modal>
  )
}

function SheetButton({ label, onPress, primary = false }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`mt-3 h-14 items-center justify-center rounded-full border-[3px] border-ink-black ${primary ? 'bg-hi-vis-yellow' : 'bg-bone-white'}`}
    >
      <Text className="font-display text-[20px] font-black uppercase text-ink-black">{label}</Text>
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
      <Text className="font-display text-[30px] font-black uppercase leading-none text-ink-black">
        Wallet didn&apos;t connect
      </Text>
      <Text className="mt-1 font-mono text-[12px] font-bold tracking-[0.06em] text-ink-black/70">
        NOTHING WAS SIGNED
      </Text>
      <Text className="mt-4 font-ui text-[15px] text-ink-black">
        1. Approve SOLGO in your wallet (Seed Vault on Seeker).
      </Text>
      <Text className="mt-1 font-ui text-[15px] text-ink-black">2. Set the wallet network to Devnet.</Text>
      <SheetButton label="Try again" primary onPress={onRetry} />
      <Pressable
        onPress={() => Linking.openURL('https://solanamobile.com/wallets')}
        accessibilityRole="link"
        className="mt-4 items-center"
      >
        <Text className="font-mono text-[12px] text-ink-black underline">I don&apos;t have a wallet</Text>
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
      <Text className="font-display text-[30px] font-black uppercase leading-none text-ink-black">
        Call didn&apos;t go through
      </Text>
      <Text className="mt-1 font-mono text-[12px] font-bold tracking-[0.06em] text-red-ink">
        TX FAILED · NO PLAY TAKEN
      </Text>
      <Text className="mt-4 font-ui text-[17px] font-extrabold text-ink-black">{title}</Text>
      <Text className="mt-1 font-ui text-[15px] text-ink-black/80">{detail}</Text>
      {needsFunds ? (
        <SheetButton label="Top up from faucet" primary onPress={() => Linking.openURL('https://faucet.solana.com')} />
      ) : null}
      <SheetButton label="Try again at live price" primary={!needsFunds} onPress={onRetry} />
      <Text className="mt-2 text-center font-mono text-[11px] text-ink-black/60">The price may have moved.</Text>
      <Pressable onPress={() => setShowRaw((s) => !s)} className="mt-3">
        <Text className="font-mono text-[11px] text-ink-black/60">{showRaw ? '▾' : '▸'} DETAILS</Text>
      </Pressable>
      {showRaw ? <Text className="mt-1 font-mono text-[10px] text-ink-black/70">{raw}</Text> : null}
    </Sheet>
  )
}

/** S6: no calls yet. */
export function EmptyBets({ onCta }: { onCta?: () => void }) {
  return (
    <View className="items-center py-4">
      <View className="rotate-[-4deg] rounded-md border-2 border-dashed border-ink-black bg-paper-shade px-6 py-3">
        <Text className="font-display text-[28px] font-black text-ink-black">▲ ?.??x</Text>
      </View>
      <Text className="mt-3 font-ui text-[16px] font-extrabold text-ink-black">No calls yet</Text>
      {onCta ? (
        <Pressable
          onPress={onCta}
          accessibilityRole="button"
          className="mt-3 rounded-full border-2 border-ink-black bg-hi-vis-yellow px-4 py-2"
        >
          <Text className="font-mono text-[12px] font-bold tracking-[0.08em] text-ink-black">MAKE A 60S CALL</Text>
        </Pressable>
      ) : null}
    </View>
  )
}
