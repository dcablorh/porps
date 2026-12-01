/**
 * Desktop-web landing for SOLGO, in Pop Trade (DESIGN.md): peach ground, a violet hero slab with a live-price sticker and
 * a coin cluster, rainbow mode cards, chunky pill buttons with the hard press edge, 2px outlines everywhere, no gradients.
 *
 * Wallet signing uses the Solana Mobile Wallet Adapter, which only exists on Android, so the web page is read-only on
 * purpose: live Pyth price, relayer status, the Ghana leaderboard, how a round works and a clear "get it on Android"
 * call to action. No fake connect button. Daylight / Night follows the player's theme preference.
 */
import { useQuery } from '@tanstack/react-query'
import { useRef, type ReactNode } from 'react'
import { Linking, Pressable, ScrollView, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { updatePrefs, usePrefsState } from '../data-access/player-prefs'
import { RELAYER_URL } from '../data-access/relayer'
import { usePythPrice } from '../data-access/use-pyth-price'
import { useWebLeaderboard } from '../data-access/use-web-leaderboard'
import { formatPlay } from '../modes/units'
import { DigitRoll } from '../ui/solgo-ui-motion'
import { Skeleton } from '../ui/solgo-ui-states'
import { POP } from '../../theme/pop-theme'

/** Falls back to the published APK (README) so the page always has a way to get the app. */
const APK_URL = process.env.EXPO_PUBLIC_APK_URL || 'https://solgo-web.vercel.app/solgo.apk'
const REPO_URL = process.env.EXPO_PUBLIC_REPO_URL
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`

const EDGE = 'border-2 border-lcd-line border-b-[5px] border-b-[#1c1c1c] active:translate-y-[3px] active:border-b-2'

const MODES = [
  { name: 'Up / Down', line: 'Call whether SOL finishes above or below the strike.', chip: 'up to 1.90×', bg: 'bg-lcd-green' },
  { name: 'Range', line: 'Bet the price stays inside a band you set. Tighter band, bigger pay.', chip: 'you pick the band', bg: 'bg-lcd-sky' },
  { name: 'Lucky', line: 'Spin a provably fair wheel for a strike and a multiplier.', chip: 'commit · reveal', bg: 'bg-lcd-pink' },
  { name: 'Moonshot', line: 'Go long or short at 2 to 25×, with hard payout caps.', chip: 'capped at 10×', bg: 'bg-lcd-orange' },
  { name: 'Arcade', line: 'Two quick skill games. No stake, just points and badges.', chip: 'just for fun', bg: 'bg-lcd-mint' },
] as const

const STEPS = [
  { n: '1', title: 'Pick a game and a clock', body: 'Turn the mode knob. Rounds run from 30 seconds to 15 minutes.', bg: 'bg-lcd-yellow' },
  { n: '2', title: 'Make the call', body: 'Flip the lever, dial a stake and see the exact payout before you press.', bg: 'bg-lcd-green' },
  { n: '3', title: 'Pyth settles it', body: 'The oracle price at expiry decides. A keeper settles for you, on-chain.', bg: 'bg-lcd-pink' },
] as const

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

/** Sticker pill button: outline + hard press edge. Primary = brand; on the brand slab use `bright`. */
function Button({ label, onPress, tone = 'brand', role = 'link' }: { label: string; onPress: () => void; tone?: 'brand' | 'bright' | 'ghost'; role?: 'link' | 'button' }) {
  const fill = tone === 'brand' ? 'bg-lcd-blue' : tone === 'bright' ? 'bg-lcd-yellow' : 'bg-lcd-panel'
  const text = tone === 'brand' ? 'text-on-brand' : tone === 'bright' ? 'text-lcd-ink' : 'text-lcd-text'
  return (
    <Pressable onPress={onPress} accessibilityRole={role} className={`items-center rounded-full px-7 py-4 ${fill} ${EDGE}`}>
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

function Sparkle({ size, fill, rotate = 0 }: { size: number; fill: string; rotate?: number }) {
  const r = size / 2
  const d = `M${r} 1 Q${r * 1.18} ${r * 0.82} ${size - 1} ${r} Q${r * 1.18} ${r * 1.18} ${r} ${size - 1} Q${r * 0.82} ${r * 1.18} 1 ${r} Q${r * 0.82} ${r * 0.82} ${r} 1Z`
  return (
    <Svg width={size} height={size} style={{ transform: [{ rotate: `${rotate}deg` }] }}>
      <Path d={d} fill={fill} stroke={POP.outline} strokeWidth={2} strokeLinejoin="round" />
    </Svg>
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
  const { width } = useWindowDimensions()
  const wide = width >= 900
  const rows = board.data?.rows.slice(0, 10) ?? []
  const live = price.data?.price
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
            <Coin size={34} fill={POP.sunburst} label="S" />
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
              onPress={() => updatePrefs({ night: !prefs.night })}
              accessibilityRole="switch"
              accessibilityState={{ checked: !!prefs.night }}
              accessibilityLabel="Night theme"
              className="rounded-full border-2 border-lcd-line bg-lcd-panel2 px-3 py-2"
            >
              <Text className="font-mono text-[12px] uppercase tracking-[0.04em] text-lcd-text">{prefs.night ? 'Daylight' : 'Night'}</Text>
            </Pressable>
            <Pressable onPress={getApp} accessibilityRole="link" className={`rounded-full bg-lcd-blue px-4 py-2 ${EDGE}`}>
              <Text className="font-mono text-[12px] uppercase tracking-[0.04em] text-on-brand">Get the app</Text>
            </Pressable>
          </View>
        </View>

        {/* hero slab: brand, radius-lg, display headline + coin cluster + live price sticker */}
        <View className={`mt-6 overflow-hidden rounded-[40px] border-2 border-lcd-line bg-lcd-blue p-8 ${wide ? 'flex-row items-center gap-10 p-14' : ''}`}>
          <View className={wide ? 'flex-1' : ''}>
            <Chip bg="bg-lcd-yellow" ink>
              Play credits · Solana devnet
            </Chip>
            <Text className={`mt-5 font-display uppercase text-on-brand ${wide ? 'text-[88px] leading-[0.9]' : 'text-[54px] leading-[0.92]'}`}>Call the next tick.</Text>
            <Text className="mt-5 max-w-[520px] font-ui text-[18px] leading-[26px] text-on-brand">
              A pocket price game for Solana Seeker. Pick a call, dial a stake, and let a live Pyth price decide the round in seconds.
            </Text>
            <View className="mt-8 flex-row flex-wrap gap-3">
              <Button label={APK_URL ? 'Download for Android' : 'Get it on Android'} tone="bright" onPress={getApp} />
              {REPO_URL ? <Button label="View the source" tone="ghost" onPress={() => Linking.openURL(REPO_URL)} /> : null}
            </View>
          </View>

          <View className={`${wide ? 'w-[400px]' : 'mt-10'} items-center`}>
            {/* coin cluster around the price sticker */}
            <View className="flex-row items-end gap-2">
              <Coin size={58} fill={POP.lime} label="▲" rotate={-8} />
              <Coin size={74} fill={POP.sunburst} label="P" rotate={6} />
              <Coin size={50} fill={POP.pink} label="▼" rotate={-4} />
              <Sparkle size={30} fill={POP.sky} rotate={8} />
            </View>
            <View className="-mt-2 w-full max-w-[360px] rounded-[28px] border-2 border-lcd-line bg-lcd-panel p-6" style={{ transform: [{ rotate: '-2deg' }] }}>
              <View className="flex-row items-center justify-between">
                <Text className="font-mono text-[12px] uppercase tracking-[0.06em] text-lcd-dim">SOL / USD · Pyth</Text>
                <View className={`flex-row items-center gap-1.5 rounded-full border-2 border-lcd-line px-2 py-0.5 ${price.isError ? 'bg-lcd-red' : 'bg-lcd-green'}`}>
                  <View className="h-2 w-2 rounded-full bg-lcd-ink" />
                  <Text className="font-mono text-[11px] uppercase text-lcd-ink">{price.isError ? 'offline' : 'live'}</Text>
                </View>
              </View>
              {price.isLoading ? (
                <Skeleton className="mt-3 h-[56px] w-48" />
              ) : (
                <DigitRoll value={live ? `$${live.toFixed(2)}` : '···'} className="mt-2 font-mono text-[56px] leading-[60px] text-lcd-text" />
              )}
              <View className="mt-4 flex-row flex-wrap gap-2">
                <Chip bg="bg-lcd-green" ink>
                  ▲ Up pays 1.90×
                </Chip>
                <Chip bg="bg-lcd-panel2">30s · 60s · 5m</Chip>
              </View>
            </View>
          </View>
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

        {/* modes: each card its own room, in its own rainbow fill */}
        <View onLayout={(e) => {
          anchors.current.modes = e.nativeEvent.layout.y
        }} className="mt-14 rounded-[40px] border-2 border-lcd-line bg-lcd-panel2 p-6 md:p-10">
          <SectionTitle kicker="Five games, one console" title="Turn the knob, pick a game" />
          <View className="flex-row flex-wrap gap-4">
            {MODES.map((m, i) => (
              <View key={m.name} className={`rounded-[28px] border-2 border-lcd-line p-6 ${m.bg}`} style={{ flexBasis: wide ? '31%' : '100%', flexGrow: 1, minHeight: 170 }}>
                <View className="flex-row items-start justify-between">
                  <Text className="font-display text-[30px] uppercase leading-[1] text-lcd-ink">{m.name}</Text>
                  <Coin size={40} fill={POP.surface} label={String(i + 1)} rotate={i % 2 ? 6 : -6} />
                </View>
                <Text className="mt-3 font-ui text-[16px] leading-[23px] text-lcd-ink">{m.line}</Text>
                <View className="mt-4 self-start rounded-full border-2 border-lcd-line bg-white px-3 py-1">
                  <Text className="font-mono text-[12px] uppercase tracking-[0.04em] text-lcd-ink">{m.chip}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* how a round works */}
        <View onLayout={(e) => {
          anchors.current.how = e.nativeEvent.layout.y
        }} className="mt-14">
          <SectionTitle kicker="How a round works" title="Three taps. One tick." />
          <View className={wide ? 'flex-row gap-4' : 'gap-4'}>
            {STEPS.map((s) => (
              <View key={s.n} className="flex-1 rounded-[28px] border-2 border-lcd-line bg-lcd-panel p-6">
                <View className={`h-14 w-14 items-center justify-center rounded-full border-2 border-lcd-line ${s.bg}`}>
                  <Text className="font-display text-[26px] text-lcd-ink">{s.n}</Text>
                </View>
                <Text className="mt-4 font-mono text-[20px] text-lcd-text">{s.title}</Text>
                <Text className="mt-1 font-ui text-[16px] leading-[23px] text-lcd-dim">{s.body}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Ghana season ranks */}
        <View onLayout={(e) => {
          anchors.current.ranks = e.nativeEvent.layout.y
        }} className="mt-14">
          <SectionTitle kicker="Harmattan season · top 10 · net PLAY" title="Ghana ranks" />
          <View className="rounded-[28px] border-2 border-lcd-line bg-lcd-panel px-6 py-2">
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
                  <View key={r.wallet} className={`flex-row items-center gap-4 py-3 ${i ? 'border-t-2 border-dashed border-lcd-line' : ''}`}>
                    <Coin size={40} fill={i === 0 ? POP.sunburst : i === 1 ? POP.sky : i === 2 ? POP.pink : POP.surfaceTint} label={String(i + 1)} />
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
        <View className={`mt-14 rounded-[40px] border-2 border-lcd-line bg-lcd-panel p-8 ${wide ? 'flex-row items-center gap-10' : ''}`}>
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
        <View onLayout={(e) => {
          anchors.current.get = e.nativeEvent.layout.y
        }} className="mt-14 items-center rounded-[40px] border-2 border-lcd-line bg-lcd-yellow p-10">
          <View className="flex-row gap-2">
            <Sparkle size={28} fill={POP.pink} rotate={-6} />
            <Sparkle size={22} fill={POP.sky} rotate={6} />
          </View>
          <Text className={`mt-3 text-center font-display uppercase text-lcd-ink ${wide ? 'text-[64px] leading-[0.95]' : 'text-[40px] leading-[1]'}`}>Get SOLGO on Android</Text>
          <Text className="mt-3 max-w-[560px] text-center font-ui text-[16px] leading-[24px] text-lcd-ink">
            Placing a call needs the app on a Seeker or any Android phone with a Solana wallet set to devnet. Desktop can watch the market and the ranks.
          </Text>
          <View className="mt-6 flex-row flex-wrap justify-center gap-3">
            {APK_URL ? <Button label="Download the APK" onPress={() => Linking.openURL(APK_URL)} /> : null}
            {REPO_URL ? <Button label="View the source" tone="ghost" onPress={() => Linking.openURL(REPO_URL)} /> : null}
          </View>
        </View>

        <Text className="mt-10 text-center font-ui text-[14px] text-lcd-dim">SOLGO · play credits on Solana devnet · no cash value · 18+ · not financial advice</Text>
      </View>
    </ScrollView>
  )
}
