/**
 * Desktop-web landing for SOLGO in the neon handheld style: dark glass panels, glowing type, the real device (a render
 * of the app's own win screen, orange or smoked) floating beside the headline with a live-price card, a ticker, and the
 * mode and step cards rising in one by one.
 * All motion uses transforms and opacity (native driver) and is skipped when the player has reduce-motion on.
 *
 * Wallet signing uses the Solana Mobile Wallet Adapter, which only exists on Android, so the web page is read-only on
 * purpose: live Pyth price, relayer status, the Ghana leaderboard, how a round works and a clear "get it on Android"
 * call to action. No fake connect button. Daylight / Night follows the player's theme preference.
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
import { DigitRoll } from '../ui/solgo-ui-motion'
import { Skeleton } from '../ui/solgo-ui-states'
import { glow, POP } from '../../theme/pop-theme'
import { SynthGrid } from '../../console/console-screens'

const APK_URL = process.env.EXPO_PUBLIC_APK_URL || 'https://solgo-web.vercel.app/solgo.apk'
const REPO_URL = process.env.EXPO_PUBLIC_REPO_URL
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`

const EDGE = 'border-b-[5px] active:translate-y-[3px] active:border-b-2'
const DEVICES = { orange: require('../../../../assets/brand/device-orange.jpg'), smoked: require('../../../../assets/brand/device-smoked.jpg') }

const MODES = [
  { name: 'Up / Down', line: 'Call whether SOL finishes above or below the strike.', chip: 'up to 1.90×', bg: POP.lime },
  { name: 'Range', line: 'Bet the price stays inside a band you set. Tighter band, bigger pay.', chip: 'you pick the band', bg: POP.sky },
  { name: 'Lucky', line: 'Spin a provably fair wheel for a strike and a multiplier.', chip: 'commit · reveal', bg: POP.pink },
  { name: 'Moonshot', line: 'Go long or short at 2 to 25×, with hard payout caps.', chip: 'capped at 10×', bg: POP.tangerine },
  { name: 'Arcade', line: 'Two quick skill games. No stake, just points and badges.', chip: 'just for fun', bg: POP.mint },
] as const

const STEPS = [
  { n: '1', title: 'Pick a game and a clock', body: 'Press HOME to choose. Rounds run from 30 seconds to 15 minutes.', bg: 'bg-lcd-yellow' },
  { n: '2', title: 'Make the call', body: 'Press ▲ or ▼, roll your stake and see the exact payout before you confirm.', bg: 'bg-lcd-green' },
  { n: '3', title: 'Pyth settles it', body: 'The oracle price at expiry decides. A keeper settles for you, on-chain.', bg: 'bg-lcd-pink' },
] as const

const TICKER = ['▲ Up pays 1.90×', 'Range · you pick the band', 'Lucky · commit and reveal', 'Moonshot · 2 to 25×', 'Arcade · just for fun', 'Play credits · no cash value', 'Devnet only · 18+']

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

/** A block that rises and fades in with its entrance value. */
function Rise({ at, children, style }: { at: Animated.Value; children: ReactNode; style?: object }) {
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: at,
          transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }],
        },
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
    const loop = Animated.loop(Animated.timing(x, { toValue: -w, duration: w * 28, easing: Easing.linear, useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [w, reduce, x])
  const copy = (key: string) => (
    <View key={key} onLayout={key === 'a' ? (e) => setW(e.nativeEvent.layout.width) : undefined} style={{ flexDirection: 'row', gap: 12, paddingRight: 12 }}>
      {TICKER.map((t, i) => (
        <View key={`${key}${i}`} className="rounded-[6px] px-4 py-1" style={{ borderWidth: 1, borderColor: i % 3 === 0 ? POP.lime : i % 3 === 1 ? POP.sunburst : POP.pink }}>
          <Text className="font-mono text-[14px] uppercase tracking-[0.04em]" style={{ color: i % 3 === 0 ? POP.lime : i % 3 === 1 ? POP.sunburst : POP.pink }}>{t}</Text>
        </View>
      ))}
    </View>
  )
  return (
    <View className="overflow-hidden rounded-[14px] border border-lcd-line bg-lcd-panel py-3" accessibilityElementsHidden>
      <Animated.View style={{ flexDirection: 'row', transform: [{ translateX: x }] }}>
        {copy('a')}
        {copy('b')}
      </Animated.View>
    </View>
  )
}

/** Sticker pill button: outline + hard press edge. Primary = brand; on the brand slab use `bright`. */
function Button({ label, onPress, tone = 'brand', role = 'link' }: { label: string; onPress: () => void; tone?: 'brand' | 'bright' | 'ghost'; role?: 'link' | 'button' }) {
  const fill = tone === 'ghost' ? 'bg-lcd-panel2 border-b-black' : 'bg-[#ff3b41] border-b-[#b3151c]'
  const text = tone === 'ghost' ? 'text-lcd-text' : 'text-white'
  return (
    <Pressable onPress={onPress} accessibilityRole={role} className={`items-center rounded-[14px] px-7 py-4 ${fill} ${EDGE}`}>
      <Text className={`font-mono text-[14px] uppercase tracking-[0.06em] ${text}`}>{label}</Text>
    </Pressable>
  )
}

function Chip({ children, bg = 'bg-lcd-panel', ink = false }: { children: ReactNode; bg?: string; ink?: boolean }) {
  return (
    <View className={`self-start rounded-full border-2 border-lcd-line px-3 py-1 ${bg}`}>
      <Text className={`font-mono text-[12px] uppercase tracking-[0.04em] ${ink ? 'text-lcd-ink' : 'text-lcd-text'}`}>{children}</Text>
    </View>
  )
}

/** Flat coin: a rainbow disc with a 2px outline and a faint inner ring (never a 3D render). */
function Coin({ size, fill, label, rotate = 0 }: { size: number; fill: string; label: string; rotate?: number }) {
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fill, borderWidth: 2, borderColor: POP.outline, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: `${rotate}deg` }] }}
    >
      <View style={{ position: 'absolute', width: size * 0.72, height: size * 0.72, borderRadius: size, borderWidth: 2, borderColor: 'rgba(28,28,28,0.35)' }} />
      <Text style={{ fontFamily: 'BowlbyOne_400Regular', fontSize: size * 0.34, color: POP.onBright }}>{label}</Text>
    </View>
  )
}

function SectionTitle({ kicker, title }: { kicker: string; title: string }) {
  return (
    <View className="mb-6">
      <Text className="font-mono text-[12px] uppercase tracking-[0.08em] text-lcd-dim">{kicker}</Text>
      <Text className="mt-1 font-display text-[40px] uppercase leading-[1] text-lcd-text">{title}</Text>
    </View>
  )
}

export function SolgoWebHome() {
  const price = usePythPrice()
  const board = useWebLeaderboard()
  const relayer = useRelayerStatus()
  const { prefs } = usePrefsState()
  const reduce = useReduceMotion()
  const { width } = useWindowDimensions()
  const wide = width >= 900
  // the device render is 590×1246; size it explicitly (the animated wrapper does not take size classes)
  const deviceW = wide ? 340 : Math.min(320, width - 96)
  const rows = board.data?.rows.slice(0, 10) ?? []
  const live = price.data?.price

  // hero entrances: coins stamp in one after another, then the price card settles
  const card = useEntrance(260)
  const heroLine = useEntrance(60)
  const modeAt = [useEntrance(200), useEntrance(280), useEntrance(360), useEntrance(440), useEntrance(520)]
  const stepAt = [useEntrance(120), useEntrance(220), useEntrance(320)]

  const scroll = useRef<ScrollViewInstance>(null)
  const anchors = useRef<Record<string, number>>({})
  const go = (k: string) => scroll.current?.scrollTo({ y: Math.max(0, (anchors.current[k] ?? 0) - 16), animated: true })
  const getApp = () => (APK_URL ? Linking.openURL(APK_URL) : go('get'))

  return (
    <ScrollView ref={scroll} className="flex-1 bg-lcd" contentContainerClassName="items-center px-4 pb-16 pt-5">
      <View className="w-full max-w-[1180px]">
        {/* nav: pills on a surface strip */}
        <View className="flex-row items-center justify-between rounded-full border-2 border-lcd-line bg-lcd-panel px-3 py-2">
          <View className="flex-row items-center gap-2 pl-1">
            <Coin size={32} fill={POP.sunburst} label="S" />
            <Text className="font-display text-[22px] text-lcd-text">SOLGO</Text>
          </View>
          {wide ? (
            <View className="flex-row gap-1">
              {[
                ['Modes', 'modes'],
                ['How it works', 'how'],
                ['Ranks', 'ranks'],
              ].map(([label, k]) => (
                <Pressable key={k} onPress={() => go(k)} accessibilityRole="link" className="rounded-full px-4 py-2 active:bg-lcd-panel2">
                  <Text className="font-mono text-[13px] uppercase tracking-[0.04em] text-lcd-text">{label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => updatePrefs({ shell: prefs.shell === 'smoked' ? 'orange' : 'smoked' })}
              accessibilityRole="switch"
              accessibilityState={{ checked: prefs.shell === 'smoked' }}
              accessibilityLabel="Smoked shell"
              className="rounded-full border-2 border-lcd-line bg-lcd-panel2 px-3 py-2"
            >
              <Text className="font-mono text-[12px] uppercase tracking-[0.04em] text-lcd-text">{prefs.shell === 'smoked' ? 'Orange' : 'Smoked'}</Text>
            </Pressable>
            <Pressable onPress={getApp} accessibilityRole="link" className={`rounded-[10px] bg-[#ff3b41] border-b-[#b3151c] px-4 py-2 ${EDGE}`}>
              <Text className="font-mono text-[12px] uppercase tracking-[0.04em] text-white">Get the app</Text>
            </Pressable>
          </View>
        </View>

        {/* hero: glowing headline beside the device itself, with a live-price card and a synthwave floor */}
        <View className="mt-6 overflow-hidden rounded-[32px] border border-lcd-line bg-lcd-panel">
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
            <SynthGrid height={220} opacity={0.28} fade={POP.surface} />
          </View>
          <View className={`p-8 ${wide ? 'flex-row items-center gap-10 p-14' : ''}`}>
            <View className={wide ? 'flex-1' : ''}>
              <Chip bg="bg-lcd-yellow" ink>
                Play credits · Solana devnet
              </Chip>
              <Rise at={heroLine}>
                <Text className={`mt-5 font-display uppercase text-lcd-text ${wide ? 'text-[84px] leading-[0.95]' : 'text-[52px] leading-[1]'}`}>Call the</Text>
                <Text className={`font-display uppercase text-lcd-green ${wide ? 'text-[84px] leading-[0.95]' : 'text-[52px] leading-[1]'}`} style={glow('rgba(61,255,154,0.7)', 24)}>
                  next tick.
                </Text>
              </Rise>
              <Rise at={heroLine} style={{ marginTop: 20 }}>
                <Text className="max-w-[480px] font-ui text-[18px] leading-[27px] text-lcd-dim">
                  A pocket price game for Solana Seeker. Press ▲ or ▼, roll your stake, and let a live Pyth price decide the round in seconds.
                </Text>
              </Rise>
              <View className="mt-8 flex-row flex-wrap gap-3">
                <Button label={APK_URL ? 'Download for Android' : 'Get it on Android'} onPress={getApp} />
                {REPO_URL ? <Button label="View the source" tone="ghost" onPress={() => Linking.openURL(REPO_URL)} /> : null}
              </View>
              <View className="mt-8 self-start rounded-[18px] border border-lcd-line bg-lcd px-5 py-4">
                <View className="flex-row items-center gap-2">
                  <View className={`h-2 w-2 rounded-full ${price.isError ? 'bg-lcd-red' : 'bg-lcd-green'}`} />
                  <Text className="font-mono text-[12px] uppercase tracking-[0.08em] text-lcd-dim">{price.isError ? 'Price offline' : 'SOL / USD · Pyth · live'}</Text>
                </View>
                {price.isLoading ? (
                  <Skeleton className="mt-2 h-[44px] w-44" />
                ) : (
                  <DigitRoll value={live ? `$${live.toFixed(2)}` : '···'} className="mt-1 font-mono text-[40px] leading-[46px] text-lcd-text" />
                )}
              </View>
            </View>

            <Animated.View
              style={{
                width: deviceW,
                alignSelf: 'center',
                marginTop: wide ? 0 : 40,
                opacity: card,
                transform: [
                  { rotate: card.interpolate({ inputRange: [0, 1], outputRange: ['10deg', '4deg'] }) },
                  { translateY: card.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) },
                ],
              }}
            >
              <Image
                source={DEVICES[prefs.shell === 'smoked' ? 'smoked' : 'orange']}
                accessibilityLabel="The SOLGO handheld showing a won call"
                resizeMode="contain"
                style={{ width: deviceW, height: Math.round((deviceW * 1246) / 590), borderRadius: 28 }}
              />
            </Animated.View>
          </View>
        </View>

        {/* ticker: sticker pills scrolling under the hero */}
        <View className="mt-6">
          <Ticker reduce={reduce} />
        </View>

        {/* status strip */}
        {RELAYER_URL ? (
          <View className="mt-5 flex-row flex-wrap items-center gap-3" accessibilityRole="text">
            <View className={`flex-row items-center gap-2 rounded-full border-2 border-lcd-line px-4 py-2 ${relayer.data?.ok ? 'bg-lcd-mint' : 'bg-lcd-panel2'}`}>
              <View className={`h-3 w-3 rounded-full border-2 border-lcd-line ${relayer.data?.ok ? 'bg-lcd-green' : 'bg-lcd-red'}`} />
              <Text className={`font-mono text-[12px] uppercase tracking-[0.04em] ${relayer.data?.ok ? 'text-lcd-ink' : 'text-lcd-text'}`}>
                {relayer.data ? 'Network fees sponsored · relayer online' : relayer.isLoading ? 'Checking the relayer…' : 'Relayer offline · the app pays its own fees'}
              </Text>
            </View>
          </View>
        ) : null}

        {/* modes: each card rises in with a stagger, in its own rainbow fill */}
        <View
          onLayout={(e) => {
            anchors.current.modes = e.nativeEvent.layout.y
          }}
          className="mt-14 rounded-[32px] border border-lcd-line bg-lcd-panel2 p-6 md:p-10"
        >
          <SectionTitle kicker="Five games, one console" title="Press HOME, pick a game" />
          <View className="flex-row flex-wrap" style={{ columnGap: '2.75%' }}>
            {MODES.map((m, i) => (
              <Rise key={m.name} at={modeAt[i]} style={{ width: wide ? '31.5%' : '100%', marginBottom: 16 }}>
                <View className="rounded-[22px] bg-lcd-panel p-6" style={{ minHeight: 170, borderWidth: 1.5, borderColor: m.bg }}>
                  <View className="flex-row items-start justify-between">
                    <Text className="font-display text-[28px] uppercase leading-[1]" style={[{ color: m.bg }, glow(m.bg, 12)]}>
                      {m.name}
                    </Text>
                    <Text className="font-mono text-[14px] text-lcd-dim">{`0${i + 1}`}</Text>
                  </View>
                  <Text className="mt-3 font-ui text-[16px] leading-[23px] text-lcd-text">{m.line}</Text>
                  <View className="mt-4 self-start rounded-[6px] px-3 py-1" style={{ borderWidth: 1, borderColor: m.bg }}>
                    <Text className="font-mono text-[12px] uppercase tracking-[0.04em]" style={{ color: m.bg }}>
                      {m.chip}
                    </Text>
                  </View>
                </View>
              </Rise>
            ))}
          </View>
        </View>

        {/* how a round works */}
        <View
          onLayout={(e) => {
            anchors.current.how = e.nativeEvent.layout.y
          }}
          className="mt-14"
        >
          <SectionTitle kicker="How a round works" title="Three taps. One tick." />
          <View className={wide ? 'flex-row gap-4' : 'gap-4'}>
            {STEPS.map((s, i) => (
              <Rise key={s.n} at={stepAt[i]} style={{ flex: 1 }}>
                <View className="rounded-[22px] border border-lcd-line bg-lcd-panel p-6">
                  <View className={`h-14 w-14 items-center justify-center rounded-full border-2 border-lcd-line ${s.bg}`}>
                    <Text className="font-display text-[26px] text-lcd-ink">{s.n}</Text>
                  </View>
                  <Text className="mt-4 font-mono text-[20px] text-lcd-text">{s.title}</Text>
                  <Text className="mt-1 font-ui text-[16px] leading-[23px] text-lcd-dim">{s.body}</Text>
                </View>
              </Rise>
            ))}
          </View>
        </View>

        {/* Ghana season ranks */}
        <View
          onLayout={(e) => {
            anchors.current.ranks = e.nativeEvent.layout.y
          }}
          className="mt-14"
        >
          <SectionTitle kicker="Harmattan season · top 10 · net PLAY" title="Ghana ranks" />
          <View className="rounded-[22px] border border-lcd-line bg-lcd-panel px-6 py-2">
            {board.isLoading ? (
              <Text className="py-5 font-ui text-[16px] text-lcd-dim">Reading the ledger…</Text>
            ) : board.isError ? (
              <Text className="py-5 font-ui text-[16px] text-lcd-dim">Ranks are unavailable right now. Try again soon.</Text>
            ) : rows.length === 0 ? (
              <Text className="py-5 font-ui text-[16px] text-lcd-dim">No settled rounds yet this season. Be the first on the board.</Text>
            ) : (
              rows.map((r, i) => {
                const up = r.netLamports >= 0n
                return (
                  <View key={r.wallet} className={`flex-row items-center gap-4 py-3 ${i ? 'border-t border-dashed border-lcd-line' : ''}`}>
                    <Coin size={40} fill={i === 0 ? POP.sunburst : i === 1 ? POP.sky : i === 2 ? POP.pink : POP.inkMuted} label={String(i + 1)} />
                    <View className="flex-1">
                      <Text className="font-mono text-[16px] text-lcd-text">{short(r.wallet)}</Text>
                      <Text className="font-ui text-[14px] text-lcd-dim">
                        {r.rounds} round{r.rounds === 1 ? '' : 's'} · {r.rounds ? Math.round((r.wins / r.rounds) * 100) : 0}% won
                      </Text>
                    </View>
                    <View className={`rounded-full border-2 border-lcd-line px-3 py-1 ${up ? 'bg-lcd-green' : 'bg-lcd-red'}`}>
                      <Text className="font-mono text-[14px] text-lcd-ink">{`${up ? '▲' : '▼'} ${formatPlay(r.netLamports, true)}`}</Text>
                    </View>
                  </View>
                )
              })
            )}
          </View>
          <Text className="mt-3 font-ui text-[14px] text-lcd-dim">GH₵ amounts in the app are indicative only. PLAY credits have no cash value.</Text>
        </View>

        {/* play safe: plain, no jokes */}
        <View className={`mt-14 rounded-[32px] border border-lcd-line bg-lcd-panel p-8 ${wide ? 'flex-row items-center gap-10' : ''}`}>
          <View className={wide ? 'flex-1' : ''}>
            <Text className="font-display text-[40px] uppercase leading-[1] text-lcd-text">Play money. Grown-ups only.</Text>
            <Text className="mt-3 font-ui text-[16px] leading-[24px] text-lcd-dim">
              PLAY credits run on Solana devnet. They can&apos;t be bought or cashed out. You set a daily loss limit when you start, and stale prices refund the round.
            </Text>
          </View>
          <View className={`flex-row flex-wrap gap-2 ${wide ? 'w-[380px]' : 'mt-5'}`}>
            {['No cash value', '18+ only', 'Daily loss limit', 'Stale price = refund', 'Devnet only', 'Not financial advice'].map((t) => (
              <Chip key={t} bg="bg-lcd-panel2">
                {t}
              </Chip>
            ))}
          </View>
        </View>

        {/* final call to action */}
        <View
          onLayout={(e) => {
            anchors.current.get = e.nativeEvent.layout.y
          }}
          className="mt-14 items-center overflow-hidden rounded-[32px] border border-lcd-yellow bg-lcd-panel p-10"
        >
          <Text className={`mt-1 text-center font-display uppercase text-lcd-yellow ${wide ? 'text-[60px] leading-[1]' : 'text-[38px] leading-[1.05]'}`} style={glow('rgba(255,210,58,0.55)', 18)}>
            Get SOLGO on Android
          </Text>
          <Text className="mt-3 max-w-[560px] text-center font-ui text-[16px] leading-[24px] text-lcd-dim">
            Placing a call needs the app on a Seeker or any Android phone with a Solana wallet set to devnet. Desktop can watch the market and the ranks.
          </Text>
          <View className="mt-6 flex-row flex-wrap justify-center gap-3">
            <Button label="Download the APK" onPress={() => Linking.openURL(APK_URL)} />
            {REPO_URL ? <Button label="View the source" tone="ghost" onPress={() => Linking.openURL(REPO_URL)} /> : null}
          </View>
        </View>

        <Text className="mt-10 text-center font-ui text-[14px] text-lcd-dim">SOLGO · play credits on Solana devnet · no cash value · 18+ · not financial advice</Text>
      </View>
    </ScrollView>
  )
}
