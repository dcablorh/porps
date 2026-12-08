# Mode screens (Lucky, Moonshot, Arcade, Ranks)

New files only. Nothing here edits `porps-feature.tsx`, the positions list or the relayer.
Display convention: **1 PLAY = 0.001 devnet SOL** (`modes/units.ts`). Display only; on-chain amounts stay in lamports.

## Wire it in (one import)

```tsx
import { ModeRouter, MODE_LIST, isPorpsMode } from '@/features/porps/modes'

// e.g. src/app/mode/[mode].tsx
export default function ModeRoute() {
  const { mode } = useLocalSearchParams<{ mode: string }>()
  return isPorpsMode(mode) ? <ModeRouter mode={mode} onBack={router.back} /> : null
}
// menu: MODE_LIST.map(m => <Link href={`/mode/${m.key}`}>{m.title}</Link>)  (m.staked = needs a wallet)
```

Or import a screen directly: `LuckyScreen`, `MoonshotScreen`, `ArcadeScreen`, `LeaderboardScreen` (all `({ onBack?: () => void })`).
Staked screens call `useMobileWallet()` and show a connect prompt when no wallet is connected. Arcade needs no wallet.

## What is where

| File | Purpose |
| --- | --- |
| `lucky-screen.tsx`, `lucky-wheel.tsx` | Stake, UP/DOWN, duration (≥60s). SPIN = `open_lucky` commit, auto-reveal after ~2s, wheel lands on the revealed slot, then countdown and result. |
| `lucky-secret-store.ts` | Secret saved to SecureStore (+ memory) **before** the commit tx, removed once revealed. On mount the screen resumes any pending spin. |
| `moonshot-screen.tsx`, `sparkline.tsx` | Long/short, leverage 2/5/10/25 (caps 3/4/6/10x shown), live P&L and liquidation price (from `modes.ts`), SETTLE EARLY only when liquidated. |
| `arcade/` | Tick Sniper + Candle Recall. `arcade-logic.ts` is pure (scoring, ladders, daily runs), `arcade-storage.ts` is AsyncStorage key `solgo.arcade.v1`. No stake, no chain calls. |
| `leaderboard-screen.tsx` | Compact Ranks screen (mockup 14, wallets only, no usernames/cities on-chain). |
| `../data-access/use-leaderboard.ts` | `useLeaderboard()` → `{ rows: [{rank, wallet, netLamports, netPlay, netGhs, wins, losses, rounds}], source: 'chain'\|'cache'\|'url'\|'empty', updatedAt, unmatched }`. |
| `../data-access/leaderboard-math.ts` | Pure `aggregate()` and `scanProgram()` (no React) for scripts and tests. |
| `../data-access/porps-events.ts` | `parsePorpsEvents(logs)`, `eventsForSignature`, `findPositionEvents`: decodes Anchor `Program data:` log lines. |
| `ui.tsx`, `tokens.ts`, `haptic.ts`, `units.ts`, `use-mode-chain.ts` | Shared primitives, colours, PLAY/local-currency formatting, and chain hooks used by the screens. |

## Leaderboard

- Scans `getSignaturesForAddress(program)` (newest first, max 300 txs per refresh, 4 in parallel), parses logs, joins `PositionOpened` (wallet, stake) with `PositionSettled` (payout). Net = payout − stake per settled position inside the season window. Pushes (payout = stake) are neither win nor loss. Refunds are not counted.
- Incremental: the cursor (`until`) is cached in AsyncStorage `solgo.leaderboard.v1`. If a refresh finds >300 new txs, the older ones are skipped (the cursor still advances). Fine for devnet volume; use an indexer or the hosted snapshot beyond that.
- Fallbacks: RPC fails → cached ranks; no cache → `EXPO_PUBLIC_LEADERBOARD_URL` JSON `[{wallet, netLamports:"…", wins, losses, rounds}]`; else empty.
- Config (all optional): `EXPO_PUBLIC_SEASON_START` (ISO date, default 2026-11-27), `EXPO_PUBLIC_GHS_PER_PLAY` (**unset by default** → shows a blank local-currency label; set only an indicative rate, it is labelled indicative everywhere), `EXPO_PUBLIC_LEADERBOARD_URL`.
- Settled rounds whose opening tx is outside the scanned window are counted in `unmatched` and not attributed.

## Arcade rules (so the UI worker doesn't need to read the code)

- Tick Sniper: 10 rounds, slot shrinks 24%→13% of the track, tick speeds up; 100–200 per hit × combo (1 + 0.25·min(combo,6)). Ladder 800/1500/2500 → 50/120/300 pts.
- Candle Recall: memorise 5 candles (6 shapes), rebuild, 3 rounds with 3.0/2.2/1.6s views; 100 per correct + 50 perfect bonus. Ladder 600/1100/1650 → 50/120/300 pts.
- 3 scored runs per UTC day; extra runs are practice (no points). Points/badges are local only: nothing is minted, no cash value.

## Deviations from the design

- Fonts use the system fallback (`tokens.ts` `F`); swap in Bricolage/Space Mono there when the font assets are added.
- Wheel is RN `Animated` + `react-native-svg` (no Reanimated). Candle/tick visuals are simplified vs. mockup 10.
- Ranks shows truncated wallet addresses (no avatars, cities, friends tab or season countdown banner yet).
- Arcade has no network leaderboard; season points are device-local.

## Known gaps / not verified on device

- Not run on a phone or emulator: only `tsc`, `expo export`, the pure-logic checks and the on-chain smoke were run. Animations, haptics, SecureStore, MWA signing and layout on small screens are untested.
- Relayer allowlist and keeper nonce discovery (keeper-ui branch) don't yet cover Lucky or Moonshot: the screens settle themselves via "SETTLE NOW"/"SETTLE EARLY" when no keeper does. Lucky must be revealed by the player within 30s; an unrevealed spin is forfeited by the program.
- Position nonce isn't stored on-chain, so the screens track their own; positions opened elsewhere aren't resumed (except pending Lucky spins).
- Dependencies added in `fee3992`: `react-native-svg`, `@react-native-async-storage/async-storage`, `expo-secure-store` (+ app.json plugin), `expo-haptics`. Rebuild the dev client after pulling.

## Checks

```
npx tsc --noEmit
npx tsc --noEmit -p anchor
npx -y tsx anchor/scripts/arcade-logic.check.ts
npx -y tsx anchor/scripts/leaderboard.check.ts            # + RPC_URL=… for a live scan
npx expo export --platform android
```
