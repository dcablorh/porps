/**
 * System states (spec §25, frames S1–S6): skeleton, banners, bottom sheets,
 * empty bets. Presentational only.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Animated, Easing, Linking, Modal, Pressable, Text, View } from 'react-native'

/** S1: pulsing skeleton block (LCD panel 55→100%, 1.4s). No spinners. */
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
      className={`mb-4 w-full max-w-sm flex-row items-center justify-between rounded-2xl border-2 border-lcd-line px-4 py-3 ${
        tone === 'warn' ? 'bg-lcd-yellow' : 'bg-lcd-panel2'
      }`}
    >
      <Text
        className={`flex-1 font-mono text-[12px] font-bold tracking-[0.04em] ${tone === 'warn' ? 'text-lcd-ink' : 'text-lcd-text'}`}
      >
        {text}
      </Text>
      {action ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          className="ml-2 rounded-full bg-lcd-panel px-3 py-1 border-2 border-lcd-line border-b-[5px] border-b-[#1c1c1c] active:translate-y-[3px] active:border-b-2"
        >
          <Text className="font-mono text-[11px] font-bold text-lcd-text">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

/** Bottom sheet: dark LCD panel with a grab handle over a 70% black scrim. */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 bg-black/55" onPress={onClose} accessibilityLabel="Close" />
      <View className="relative">
        <View className="rounded-t-[40px] border-2 border-b-0 border-lcd-line bg-lcd-panel px-6 pb-10 pt-3">
          <View className="mb-4 h-1.5 w-12 self-center rounded-full bg-lcd-line" />
          {children}
        </View>
      </View>
    </Modal>
  )
}

function SheetButton({ label, onPress, primary = false }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`mt-3 h-14 items-center justify-center rounded-full border-2 border-lcd-line border-b-[5px] border-b-[#1c1c1c] active:translate-y-[3px] active:border-b-2 ${primary ? 'bg-lcd-blue' : 'bg-lcd-panel'}`}
    >
      <Text className={`font-mono text-[16px] uppercase tracking-[0.04em] ${primary ? 'text-on-brand' : 'text-lcd-text'}`}>{label}</Text>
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
      <Text className="font-display text-[28px] uppercase leading-none text-lcd-text">
        Wallet didn&apos;t connect
      </Text>
      <Text className="mt-1 font-mono text-[12px] font-bold tracking-[0.06em] text-lcd-dim">
        NOTHING WAS SIGNED
      </Text>
      <Text className="mt-4 font-ui text-[15px] text-lcd-text">
        1. Approve PORPS in your wallet (Seed Vault on Seeker).
      </Text>
      <Text className="mt-1 font-ui text-[15px] text-lcd-text">2. Set the wallet network to Devnet.</Text>
      <SheetButton label="Try again" primary onPress={onRetry} />
      <Pressable
        onPress={() => Linking.openURL('https://solanamobile.com/wallets')}
        accessibilityRole="link"
        className="mt-4 items-center"
      >
        <Text className="font-mono text-[12px] text-lcd-text underline">I don&apos;t have a wallet</Text>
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
      <Text className="font-display text-[28px] uppercase leading-none text-lcd-text">
        Call didn&apos;t go through
      </Text>
      <Text className="mt-1 font-mono text-[12px] font-bold tracking-[0.06em] text-lcd-red">
        TX FAILED · NO PLAY TAKEN
      </Text>
      <Text className="mt-4 font-ui text-[17px] font-extrabold text-lcd-text">{title}</Text>
      <Text className="mt-1 font-ui text-[15px] text-lcd-dim">{detail}</Text>
      {needsFunds ? (
        <SheetButton label="Top up from faucet" primary onPress={() => Linking.openURL('https://faucet.solana.com')} />
      ) : null}
      <SheetButton label="Try again at live price" primary={!needsFunds} onPress={onRetry} />
      <Text className="mt-2 text-center font-mono text-[11px] text-lcd-dim">The price may have moved.</Text>
      <Pressable onPress={() => setShowRaw((s) => !s)} className="mt-3">
        <Text className="font-mono text-[11px] text-lcd-dim">{showRaw ? '▾' : '▸'} DETAILS</Text>
      </Pressable>
      {showRaw ? <Text className="mt-1 font-mono text-[10px] text-lcd-dim">{raw}</Text> : null}
    </Sheet>
  )
}

/** S6: no calls yet. */
export function EmptyBets({ onCta }: { onCta?: () => void }) {
  return (
    <View className="items-center py-4">
      <View className="rotate-[-4deg] rounded-full border-2 border-lcd-line bg-lcd-yellow px-6 py-3">
        <Text className="font-display text-[26px] text-lcd-ink">▲ ?.??x</Text>
      </View>
      <Text className="mt-3 font-ui text-[16px] font-extrabold text-lcd-text">No calls yet</Text>
      {onCta ? (
        <Pressable
          onPress={onCta}
          accessibilityRole="button"
          className="mt-4 rounded-full bg-lcd-blue px-5 py-2 border-2 border-lcd-line border-b-[5px] border-b-[#1c1c1c] active:translate-y-[3px] active:border-b-2"
        >
          <Text className="font-mono text-[12px] font-bold tracking-[0.08em] text-on-brand">MAKE A 60S CALL</Text>
        </Pressable>
      ) : null}
    </View>
  )
}
