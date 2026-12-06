/**
 * Desktop-web landing for PORPS — the handheld, catalogue-style page.
 *
 * Merged system (docs/design/porps-arcade-sketchpad.md §9): Sunbeam Yellow does the fills, Electric Violet does
 * everything interactive, warm Carbon does the type, Jersey 10 says the numbers. The page is built as full-width
 * colour bands the way a product catalogue is — Sunbeam hero, cloud games shelf, sand steps, paper ranks, one Ember
 * Crust band for the safety copy — so it reads as a physical toy in a printed brochure, not a SaaS landing.
 *
 * Wallet signing needs the Solana Mobile Wallet Adapter (Android only), so web is read-only by design: live Pyth
 * price, relayer status, the Ghana leaderboard, how a round works, and a clear "get it on Android" call to action.
 * No fake connect button. All motion is transform/opacity and is skipped when reduce-motion is on.
 */
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Animated, Easing, Image, Linking, Pressable, ScrollView, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native'
import { useReduceMotion } from '../../console/motion'
import { updatePrefs, usePrefsState } from '../data-access/player-prefs'
import { RELAYER_URL } from '../data-access/relayer'
import { usePythPrice } from '../data-access/use-pyth-price'
import { useWebLeaderboard } from '../data-access/use-web-leaderboard'
import { formatPlay } from '../modes/units'
import { DigitRoll } from '../ui/porps-ui-motion'
import { Skeleton } from '../ui/porps-ui-states'
import { CARD_SHADOW, POP_FONT } from '../../theme/pop-theme'

const APK_URL = process.env.EXPO_PUBLIC_APK_URL || 'https://solgo-web.vercel.app/solgo.apk'
const REPO_URL = process.env.EXPO_PUBLIC_REPO_URL
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`

const DEVICES = {
  orange: require('../../../../assets/brand/device-orange.jpg'),
  smoked: require('../../../../assets/brand/device-smoked.jpg'),
}

/** One hue per game, exactly as the app's cartridges. */
const MODES = [
  { name: 'Up / Down', line: 'Call whether SOL finishes above or below the strike.', chip: 'up to 1.90×', cart: '#ffc500', ink: '#312f27' },
  { name: 'Range', line: 'Bet the price stays inside a band you set. Tighter band, bigger pay.', chip: 'you pick the band', cart: '#7700ff', ink: '#ffffff' },
  { name: 'Lucky', line: 'Spin a provably fair wheel for a strike and a multiplier.', chip: 'commit · reveal', cart: '#ff5e24', ink: '#312f27' },
  { name: 'Moonshot', line: 'Go long or short at 2 to 25×, with hard payout caps.', chip: 'capped at 10×', cart: '#466cf3', ink: '#ffffff' },
  { name: 'Arcade', line: 'Two quick skill games. No stake, just points and badges.', chip: 'just for fun', cart: '#ff8562', ink: '#312f27' },
] as const

const STEPS = [
  { n: '1', title: 'Pick a game and a clock', body: 'Press HOME to choose. Rounds run from 30 seconds to 15 minutes.' },
  { n: '2', title: 'Make the call', body: 'Press ▲ or ▼, roll your stake and see the exact payout before you confirm.' },
  { n: '3', title: 'Pyth settles it', body: 'The oracle price at expiry decides. A keeper settles for you, on-chain.' },
] as const

const TICKER = [
  '▲ Up pays 1.90×',
  'Range · you pick the band',
  'Lucky · commit and reveal',
  'Moonshot · 2 to 25×',
  'Arcade · just for fun',
  'Play credits · no cash value',
  'Devnet only · 18+',
]

const SAFETY = ['No cash value', '18+ only', 'Daily loss limit', 'Stale price = refund', 'Devnet only', 'Not financial advice']

function useRelayerStatus() {
  return useQuery({
    queryKey: ['relayer-health'],
    enabled: !!RELAYER_URL,
    refetchInterval: 15_000,
    retry: false,
    queryFn: async () => {
      const r = await fetch(`${RELAYER_URL}/health`)
      if (!r.ok) throw new Error(String(r.status))
      return (await r.json()) as { ok: boolean; keeper: { running: boolean }; sponsored: number }
    },
  })
}

/** 0 → 1 once on mount, after `delay` ms, on the native driver. Starts at 1 when reduce-motion is on. */
function useEntrance(delay = 0) {
  const reduce = useReduceMotion()
  const [v] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (reduce) {
      v.setValue(1)
      return
    }
    Animated.spring(v, { toValue: 1, delay, damping: 16, stiffness: 180, mass: 0.8, useNativeDriver: true }).start()
  }, [v, delay, reduce])
  return v
}

function Rise({ at, children, style }: { at: Animated.Value; children: ReactNode; style?: object }) {
  return (
    <Animated.View
      style={[
        style,
        { opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  )
}

/** Scrolling sticker ticker. Two copies side by side; the loop moves one copy's width, so it never jumps. */
function Ticker({ reduce }: { reduce: boolean }) {
  const [w, setW] = useState(0)
  const [x] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (!w || reduce) return
    x.setValue(0)
    const loop = Animated.loop(Animated.timing(x, { toValue: -w, duration: w * 30, easing: Easing.linear, useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [w, reduce, x])
  const copy = (key: string) => (
    <View
      key={key}
      onLayout={key === 'a' ? (e) => setW(e.nativeEvent.layout.width) : undefined}
      style={{ flexDirection: 'row', gap: 10, paddingRight: 10 }}
    >
      {TICKER.map((t, i) => (
        <View
          key={`${key}${i}`}
          style={{
            backgroundColor: i % 2 === 0 ? '#ffc500' : '#ffffff',
            borderRadius: 9999,
            paddingHorizontal: 14,
            paddingVertical: 6,
          }}
        >
          <Text style={{ fontFamily: POP_FONT.label, fontSize: 12, letterSpacing: 0.4, color: '#312f27' }}>{t}</Text>
        </View>
      ))}
    </View>
  )
  return (
    <View style={{ overflow: 'hidden', paddingVertical: 10 }} accessibilityElementsHidden>
      <Animated.View style={{ flexDirection: 'row', transform: [{ translateX: x }] }}>
        {copy('a')}
        {copy('b')}
      </Animated.View>
    </View>
  )
}

/** The one primary action: Sunbeam pill. Companion: Carbon. Outline: violet (interactive). */
function Button({
  label,
  onPress,
  tone = 'brand',
  role = 'link',
}: {
  label: string
  onPress: () => void
  tone?: 'brand' | 'ink' | 'ghost'
  role?: 'link' | 'button'
}) {
  const style =
    tone === 'brand'
      ? { backgroundColor: '#ffc500' }
      : tone === 'ink'
        ? { backgroundColor: '#312f27' }
        : { borderWidth: 2, borderColor: '#7700ff' }
  const color = tone === 'ink' ? '#ffffff' : tone === 'ghost' ? '#7700ff' : '#312f27'
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      style={[{ borderRadius: 9999, paddingHorizontal: 28, paddingVertical: 16 }, style]}
    >
      <Text style={{ fontFamily: POP_FONT.heavy, fontSize: 16, color }}>{label}</Text>
    </Pressable>
  )
}

function Pill({ children, bg = '#ffffff', color = '#5c6066', border }: { children: ReactNode; bg?: string; color?: string; border?: string }) {
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: bg,
        borderRadius: 9999,
        paddingHorizontal: 12,
        paddingVertical: 6,
        ...(border ? { borderWidth: 2, borderColor: border } : null),
      }}
    >
      <Text style={{ fontFamily: POP_FONT.label, fontSize: 11, letterSpacing: 0.7, textTransform: 'uppercase', color }}>
        {children}
      </Text>
    </View>
  )
}

/** A numbered cartridge disc — the hand-held hardware cue. */
function Dial({ n, fill = '#ffc500' }: { n: string; fill?: string }) {
  return (
    <View
      style={{
        width: 52,
        height: 52,
        borderRadius: 9999,
        backgroundColor: fill,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontFamily: POP_FONT.display, fontSize: 26, lineHeight: 30, color: '#312f27' }}>{n}</Text>
    </View>
  )
}

function SectionHead({ kicker, title, onDark = false }: { kicker: string; title: string; onDark?: boolean }) {
  return (
    <View style={{ marginBottom: 22 }}>
      <Text
        style={{
          fontFamily: POP_FONT.label,
          fontSize: 11,
          letterSpacing: 1,
          textTransform: 'uppercase',
          color: onDark ? 'rgba(255,255,255,0.6)' : '#5c6066',
        }}
      >
        {kicker}
      </Text>
      <Text
        style={{
          marginTop: 6,
          fontFamily: POP_FONT.display,
          fontSize: 42,
          lineHeight: 42,
          color: onDark ? '#ffffff' : '#312f27',
        }}
      >
        {title}
      </Text>
    </View>
  )
}

export function PorpsWebHome() {
  const price = usePythPrice()
  const board = useWebLeaderboard()
  const relayer = useRelayerStatus()
  const { prefs } = usePrefsState()
  const reduce = useReduceMotion()
  const { width } = useWindowDimensions()
  const wide = width >= 900
  // the device render is 590×1246; size it explicitly (the animated wrapper does not take size classes)
  const deviceW = wide ? 330 : Math.min(300, width - 88)
  const rows = board.data?.rows.slice(0, 10) ?? []
  const live = price.data?.price

  const card = useEntrance(260)
  const heroLine = useEntrance(60)
  const modeAt = [useEntrance(180), useEntrance(260), useEntrance(340), useEntrance(420), useEntrance(500)]
  const stepAt = [useEntrance(120), useEntrance(220), useEntrance(320)]

  const scroll = useRef<ScrollViewInstance>(null)
  const anchors = useRef<Record<string, number>>({})
  const go = (k: string) => scroll.current?.scrollTo({ y: Math.max(0, (anchors.current[k] ?? 0) - 16), animated: true })
  const getApp = () => (APK_URL ? Linking.openURL(APK_URL) : go('get'))

  return (
    <ScrollView ref={scroll} style={{ flex: 1, backgroundColor: '#f2f2f2' }} contentContainerStyle={{ alignItems: 'center', paddingBottom: 0 }}>
      <View style={{ width: '100%', maxWidth: 1180 }}>

        {/* ---------------------------------------------------------------- nav */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            paddingVertical: 16,
            backgroundColor: '#ffc500',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: '#312f27' }} />
            <Text style={{ fontFamily: POP_FONT.display, fontSize: 26, lineHeight: 30, color: '#312f27' }}>porps</Text>
          </View>
          {wide ? (
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {[
                ['Games', 'modes'],
                ['How it works', 'how'],
                ['Ranks', 'ranks'],
              ].map(([label, k]) => (
                <Pressable key={k} onPress={() => go(k)} accessibilityRole="link" style={{ paddingHorizontal: 14, paddingVertical: 8 }}>
                  <Text style={{ fontFamily: POP_FONT.heavy, fontSize: 14, color: '#312f27' }}>{label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => updatePrefs({ shell: prefs.shell === 'smoked' ? 'orange' : 'smoked' })}
              accessibilityRole="switch"
              accessibilityState={{ checked: prefs.shell === 'smoked' }}
              accessibilityLabel="Smoked shell"
              style={{ borderRadius: 9999, borderWidth: 2, borderColor: 'rgba(49,47,39,0.25)', paddingHorizontal: 12, paddingVertical: 8 }}
            >
              <Text style={{ fontFamily: POP_FONT.label, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: '#312f27' }}>
                {prefs.shell === 'smoked' ? 'Orange' : 'Smoked'}
              </Text>
            </Pressable>
            <Pressable
              onPress={getApp}
              accessibilityRole="link"
              style={{ borderRadius: 9999, backgroundColor: '#7700ff', paddingHorizontal: 18, paddingVertical: 11 }}
            >
              <Text style={{ fontFamily: POP_FONT.heavy, fontSize: 13, color: '#ffffff' }}>Get the app</Text>
            </Pressable>
          </View>
        </View>

        {/* ---------------------------------------------------------------- hero band */}
        <View style={{ backgroundColor: '#ffc500', paddingHorizontal: wide ? 44 : 22, paddingTop: wide ? 34 : 20, paddingBottom: wide ? 54 : 34 }}>
          <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'flex-start', gap: wide ? 40 : 0 }}>
            <View style={{ flex: wide ? 1 : undefined }}>
              <Pill bg="#312f27" color="#ffffff">
                Play credits · Solana devnet
              </Pill>
              <Rise at={heroLine}>
                <Text
                  style={{
                    marginTop: 18,
                    fontFamily: POP_FONT.display,
                    textTransform: 'uppercase',
                    fontSize: wide ? 88 : 56,
                    lineHeight: wide ? 84 : 54,
                    color: '#312f27',
                  }}
                >
                  Call the
                </Text>
                <Text
                  style={{
                    fontFamily: POP_FONT.display,
                    textTransform: 'uppercase',
                    fontSize: wide ? 88 : 56,
                    lineHeight: wide ? 84 : 54,
                    color: '#ff5e24',
                  }}
                >
                  next tick.
                </Text>
              </Rise>
              <Rise at={heroLine} style={{ marginTop: 18 }}>
                <Text style={{ maxWidth: 470, fontFamily: POP_FONT.body, fontSize: 17, lineHeight: 26, color: '#5a4c14' }}>
                  A pocket price game for Solana Seeker. Press ▲ or ▼, roll your stake, and let a live Pyth price decide
                  the round in seconds.
                </Text>
              </Rise>
              <View style={{ marginTop: 26, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <Button label={APK_URL ? 'Download for Android' : 'Get it on Android'} onPress={getApp} tone="ink" />
                {REPO_URL ? <Button label="View the source" tone="ghost" onPress={() => Linking.openURL(REPO_URL)} /> : null}
              </View>

              {/* live price: a paper card sitting on the yellow */}
              <View
                style={{
                  marginTop: 26,
                  alignSelf: 'flex-start',
                  backgroundColor: '#ffffff',
                  borderRadius: 24,
                  paddingHorizontal: 18,
                  paddingVertical: 14,
                  minWidth: 210,
                  ...CARD_SHADOW,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 99, backgroundColor: price.isError ? '#f34646' : '#ff5e24' }} />
                  <Text style={{ fontFamily: POP_FONT.label, fontSize: 10, letterSpacing: 0.9, textTransform: 'uppercase', color: '#5c6066' }}>
                    {price.isError ? 'Price offline' : 'SOL / USD · Pyth · live'}
                  </Text>
                </View>
                {price.isLoading ? (
                  <Skeleton className="mt-2 h-[42px] w-44" />
                ) : (
                  <DigitRoll
                    value={live ? `$${live.toFixed(2)}` : '···'}
                    className="mt-1 font-display text-[40px] leading-[42px] text-lcd-text"
                  />
                )}
              </View>
            </View>

            <Animated.View
              style={{
                width: deviceW,
                alignSelf: 'center',
                marginTop: wide ? 0 : 34,
                opacity: card,
                transform: [
                  { rotate: card.interpolate({ inputRange: [0, 1], outputRange: ['10deg', '4deg'] }) },
                  { translateY: card.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) },
                ],
              }}
            >
              <Image
                source={DEVICES[prefs.shell === 'smoked' ? 'smoked' : 'orange']}
                accessibilityLabel="The PORPS handheld showing a won call"
                resizeMode="contain"
                style={{ width: deviceW, height: Math.round((deviceW * 1246) / 590), borderRadius: 28 }}
              />
            </Animated.View>
          </View>
        </View>

        {/* ---------------------------------------------------------------- ticker strip (carbon) */}
        <View style={{ backgroundColor: '#312f27', paddingHorizontal: 16 }}>
          <Ticker reduce={reduce} />
        </View>

        {/* ---------------------------------------------------------------- games shelf */}
        <View
          onLayout={(e) => {
            anchors.current.modes = e.nativeEvent.layout.y
          }}
          style={{ backgroundColor: '#f2f2f2', paddingHorizontal: wide ? 44 : 20, paddingTop: 44, paddingBottom: 20 }}
        >
          <SectionHead kicker="Five cartridges, one console" title="Press HOME, pick a game" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: '2.4%' }}>
            {MODES.map((m, i) => (
              <Rise key={m.name} at={modeAt[i]} style={{ width: wide ? '31.7%' : '100%', marginBottom: 16 }}>
                <View style={{ borderRadius: 24, backgroundColor: m.cart, padding: 20, minHeight: 176 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                    <Text style={{ fontFamily: POP_FONT.display, fontSize: 30, lineHeight: 32, color: m.ink }}>{m.name}</Text>
                    <Text style={{ fontFamily: POP_FONT.label, fontSize: 12, color: m.ink, opacity: 0.6 }}>{`0${i + 1}`}</Text>
                  </View>
                  <Text style={{ marginTop: 10, fontFamily: POP_FONT.body, fontSize: 15, lineHeight: 22, color: m.ink }}>{m.line}</Text>
                  <View
                    style={{
                      marginTop: 14,
                      alignSelf: 'flex-start',
                      borderRadius: 9999,
                      backgroundColor: m.ink === '#ffffff' ? 'rgba(255,255,255,0.18)' : 'rgba(49,47,39,0.14)',
                      paddingHorizontal: 11,
                      paddingVertical: 5,
                    }}
                  >
                    <Text style={{ fontFamily: POP_FONT.label, fontSize: 11, letterSpacing: 0.5, color: m.ink }}>{m.chip}</Text>
                  </View>
                </View>
              </Rise>
            ))}
            {/* the shelf's sixth slot: the leaderboard */}
            <Rise at={modeAt[4]} style={{ width: wide ? '31.7%' : '100%', marginBottom: 16 }}>
              <Pressable
                onPress={() => go('ranks')}
                accessibilityRole="link"
                style={{
                  borderRadius: 24,
                  backgroundColor: '#ffffff',
                  padding: 20,
                  minHeight: 176,
                  borderWidth: 2,
                  borderColor: '#7700ff',
                }}
              >
                <Text style={{ fontFamily: POP_FONT.display, fontSize: 30, lineHeight: 32, color: '#312f27' }}>Ranks</Text>
                <Text style={{ marginTop: 10, fontFamily: POP_FONT.body, fontSize: 15, lineHeight: 22, color: '#5c6066' }}>
                  The season board. Every settled round counts, and your row is highlighted.
                </Text>
                <Text style={{ marginTop: 14, fontFamily: POP_FONT.heavy, fontSize: 13, color: '#7700ff' }}>See who is ahead →</Text>
              </Pressable>
            </Rise>
          </View>

          {/* relayer status: one pill, no ceremony */}
          {RELAYER_URL ? (
            <View style={{ marginTop: 6, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }} accessibilityRole="text">
              <Pill bg={relayer.data?.ok ? '#e3f1fe' : '#efefef'} color="#5c6066">
                {relayer.data
                  ? 'Network fees sponsored · relayer online'
                  : relayer.isLoading
                    ? 'Checking the relayer…'
                    : 'Relayer offline · the app pays its own fees'}
              </Pill>
            </View>
          ) : null}
        </View>

        {/* ---------------------------------------------------------------- how a round works (sand band) */}
        <View
          onLayout={(e) => {
            anchors.current.how = e.nativeEvent.layout.y
          }}
          style={{ backgroundColor: '#e9e4d9', paddingHorizontal: wide ? 44 : 20, paddingTop: 40, paddingBottom: 34 }}
        >
          <SectionHead kicker="How a round works" title="Three taps. One tick." />
          <View style={{ flexDirection: wide ? 'row' : 'column', gap: 14 }}>
            {STEPS.map((s, i) => (
              <Rise key={s.n} at={stepAt[i]} style={{ flex: 1 }}>
                <View style={{ borderRadius: 24, backgroundColor: '#ffffff', padding: 20, ...CARD_SHADOW }}>
                  <Dial n={s.n} fill={i === 0 ? '#ffc500' : i === 1 ? '#ff8562' : '#466cf3'} />
                  <Text style={{ marginTop: 14, fontFamily: POP_FONT.heavy, fontSize: 17, color: '#312f27' }}>{s.title}</Text>
                  <Text style={{ marginTop: 6, fontFamily: POP_FONT.body, fontSize: 14, lineHeight: 21, color: '#5c6066' }}>{s.body}</Text>
                </View>
              </Rise>
            ))}
          </View>
        </View>

        {/* ---------------------------------------------------------------- ranks (paper) */}
        <View
          onLayout={(e) => {
            anchors.current.ranks = e.nativeEvent.layout.y
          }}
          style={{ backgroundColor: '#ffffff', paddingHorizontal: wide ? 44 : 20, paddingTop: 40, paddingBottom: 34 }}
        >
          <SectionHead kicker="Harmattan season · top 10 · net PLAY" title="Ghana ranks" />
          <View style={{ borderRadius: 24, backgroundColor: '#f2f2f2', paddingHorizontal: 16, paddingVertical: 4 }}>
            {board.isLoading ? (
              <Text style={{ paddingVertical: 18, fontFamily: POP_FONT.body, fontSize: 15, color: '#5c6066' }}>Reading the ledger…</Text>
            ) : board.isError ? (
              <Text style={{ paddingVertical: 18, fontFamily: POP_FONT.body, fontSize: 15, color: '#5c6066' }}>
                Ranks are unavailable right now. Try again soon.
              </Text>
            ) : rows.length === 0 ? (
              <Text style={{ paddingVertical: 18, fontFamily: POP_FONT.body, fontSize: 15, color: '#5c6066' }}>
                No settled rounds yet this season. Be the first on the board.
              </Text>
            ) : (
              rows.map((r, i) => {
                const up = r.netLamports >= 0n
                const rankFill = i === 0 ? '#ffc500' : i === 1 ? '#e3f1fe' : i === 2 ? '#ff8562' : '#efefef'
                return (
                  <View
                    key={r.wallet}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 14,
                      paddingVertical: 12,
                      borderTopWidth: i ? 1 : 0,
                      borderTopColor: '#e6e6e6',
                    }}
                  >
                    <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: rankFill, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontFamily: POP_FONT.display, fontSize: 20, lineHeight: 22, color: '#312f27' }}>{i + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: POP_FONT.heavy, fontSize: 15, color: '#312f27' }}>{short(r.wallet)}</Text>
                      <Text style={{ fontFamily: POP_FONT.body, fontSize: 12, color: '#5c6066' }}>
                        {r.rounds} round{r.rounds === 1 ? '' : 's'} · {r.rounds ? Math.round((r.wins / r.rounds) * 100) : 0}% won
                      </Text>
                    </View>
                    <View
                      style={{
                        borderRadius: 9999,
                        backgroundColor: up ? '#ffc500' : '#f34646',
                        paddingHorizontal: 12,
                        paddingVertical: 5,
                      }}
                    >
                      <Text style={{ fontFamily: POP_FONT.display, fontSize: 17, lineHeight: 19, color: up ? '#312f27' : '#ffffff' }}>
                        {`${up ? '▲' : '▼'} ${formatPlay(r.netLamports, true)}`}
                      </Text>
                    </View>
                  </View>
                )
              })
            )}
          </View>
          <Text style={{ marginTop: 12, fontFamily: POP_FONT.body, fontSize: 12, color: '#989ea4' }}>
            GH₵ amounts in the app are indicative only. PLAY credits have no cash value.
          </Text>
        </View>

        {/* ---------------------------------------------------------------- play safe (the one ember band) */}
        <View style={{ backgroundColor: '#6c3200', paddingHorizontal: wide ? 44 : 20, paddingTop: 40, paddingBottom: 40 }}>
          <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'flex-start', gap: wide ? 40 : 18 }}>
            <View style={{ flex: wide ? 1 : undefined }}>
              <Text style={{ fontFamily: POP_FONT.display, fontSize: 42, lineHeight: 42, color: '#ffffff' }}>
                Play money. Grown-ups only.
              </Text>
              <Text style={{ marginTop: 12, fontFamily: POP_FONT.body, fontSize: 15, lineHeight: 24, color: '#f5e6dc' }}>
                PLAY credits run on Solana devnet. They can&apos;t be bought or cashed out. You set a daily loss limit when
                you start, and stale prices refund the round.
              </Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: wide ? 360 : undefined }}>
              {SAFETY.map((t) => (
                <Pill key={t} bg="rgba(255,255,255,0.12)" color="#f5e6dc">
                  {t}
                </Pill>
              ))}
            </View>
          </View>
        </View>

        {/* ---------------------------------------------------------------- final call to action */}
        <View
          onLayout={(e) => {
            anchors.current.get = e.nativeEvent.layout.y
          }}
          style={{ backgroundColor: '#ffc500', paddingHorizontal: wide ? 44 : 20, paddingVertical: 48, alignItems: 'center' }}
        >
          <Text
            style={{
              textAlign: 'center',
              fontFamily: POP_FONT.display,
              textTransform: 'uppercase',
              fontSize: wide ? 62 : 40,
              lineHeight: wide ? 62 : 42,
              color: '#312f27',
            }}
          >
            Get PORPS on Android
          </Text>
          <Text
            style={{
              marginTop: 12,
              maxWidth: 560,
              textAlign: 'center',
              fontFamily: POP_FONT.body,
              fontSize: 15,
              lineHeight: 24,
              color: '#5a4c14',
            }}
          >
            Placing a call needs the app on a Seeker or any Android phone with a Solana wallet set to devnet. Desktop can
            watch the market and the ranks.
          </Text>
          <View style={{ marginTop: 22, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
            <Button label="Download the APK" onPress={() => Linking.openURL(APK_URL)} tone="ink" />
            {REPO_URL ? <Button label="View the source" tone="ghost" onPress={() => Linking.openURL(REPO_URL)} /> : null}
          </View>
        </View>

        {/* ---------------------------------------------------------------- footer */}
        <View style={{ backgroundColor: '#312f27', paddingHorizontal: wide ? 44 : 20, paddingVertical: 26 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 22, height: 22, borderRadius: 7, backgroundColor: '#ffc500' }} />
              <Text style={{ fontFamily: POP_FONT.display, fontSize: 22, lineHeight: 24, color: '#ffffff' }}>porps</Text>
            </View>
            <Text style={{ fontFamily: POP_FONT.body, fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>
              Play credits on Solana devnet · no cash value · 18+ · not financial advice
            </Text>
          </View>
        </View>
      </View>
    </ScrollView>
  )
}
