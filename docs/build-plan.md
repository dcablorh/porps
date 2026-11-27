# Build Plan — PIPS-style Gamified Trading Console on Solana (blue theme)

> Goal: a complete, working clone of the PIPS experience on Solana: a 3D game-console UI where users bet on price moves, settled against Pyth, with embedded wallets, sponsored gas, referrals, leaderboard, and arcade games. Brand color: **blue** (replaces PIPS yellow).

## 0. Product definition (what we are building)

- A web app that looks like a handheld console (Teenage Engineering style): one canvas screen, physical buttons, knobs, sound, haptics.
- Under the hood: short-duration price bets settled by a Solana program using Pyth oracle prices.
- Modes at launch: **Range**, **Up or Down (Moonshot)**. Later: **Lucky** (random strike + multiplier), **Arcade** (off-chain skill games).
- No token. Footer disclaimer like PIPS ("This platform has no token. Any coin claiming to be ours is a scam.").

## 1. Architecture overview

```
┌───────────────────────────── Browser ─────────────────────────────┐
│  React + Vite + Tailwind                                          │
│  ├─ ConsoleCanvas (R3F/Three.js)  ← the 3D console, blue materials│
│  ├─ Game screens: Range / UpDown / Lucky / Arcade                 │
│  ├─ Privy (Solana embedded wallet)                                │
│  └─ TanStack Query  ← prices, positions, leaderboard              │
└──────────────┬────────────────────────────────────────────────────┘
               │ JSON-RPC (Helius/QuickNode) + our REST API
┌──────────────▼────────────────────────────────────────────────────┐
│  Backend (Node/TypeScript, e.g. Hono on Fly/Railway)              │
│  ├─ Relayer: signs + sponsors gas (fee payer)                     │
│  ├─ Keeper: watches expiries, calls settle                        │
│  ├─ Pricing engine: multipliers, range bounds, exposure limits    │
│  ├─ Auth: Privy JWT → session                                     │
│  ├─ Postgres: users, referrals, leaderboard, config, audit log    │
│  └─ Indexer: listens to program logs → fills DB                   │
└──────────────┬────────────────────────────────────────────────────┘
               │
┌──────────────▼────────────────────────────────────────────────────┐
│  Solana program (Anchor)                                          │
│  ├─ initialize (config: assets, bounds, fees, treasury)           │
│  ├─ open_position (range / updown, stake, expiry)                 │
│  ├─ settle_position (Pyth price at expiry → payout)               │
│  ├─ refund_expired (oracle-failure path)                          │
│  └─ admin: pause, update config, treasury ops                     │
│  Treasury = program PDA vault (SOL and/or USDC)                   │
└───────────────────────────────────────────────────────────────────┘
               │
          Pyth price feeds (SOL/USD first)
```

## 2. Phase 1 — Solana program (the core, ~week 1–2)

**Stack:** Anchor, Rust, `anchor-client` tests with solana-bankrun + a mocked Pyth account, then devnet with the real Pyth SOL/USD feed.

Accounts & state:
- `Config` (PDA): admin, treasury, fee bps, min/max stake, max payout multiplier cap, allowed assets (Pyth feed pubkey + max staleness per asset), pause flag.
- `Position` (PDA, one per bet): user, asset feed, mode (Range | UpDown), stake, multiplier (locked at open), strike/bounds, opened_at, expiry, status (Open | Won | Lost | Refunded), payout.
- `Treasury` (PDA vault) holding payout liquidity.

Instructions:
1. `open_position` — user transfers stake into treasury; program validates stake bounds, expiry within allowed windows (e.g. 2/5/15/60 min), and the multiplier/range passed by the client is within on-chain caps. Emits event `PositionOpened`.
2. `settle_position` — **permissionless**; reads the Pyth price account, checks staleness, checks expiry passed, computes win/loss:
   - UpDown: price_at_expiry vs strike (+/- threshold).
   - Range: price_at_expiry inside [low, high] → win; a touch-out mid-window is settled by the keeper recording an exit price (v1 simplification: settle only at expiry — document this).
   - Pays `stake × multiplier − fee` on win; treasury keeps stake on loss. Emits `PositionSettled`.
3. `refund_expired` — if the oracle is stale/broken past a grace window, refund stake minus nothing; protects users.
4. Admin: `update_config`, `pause`, `deposit_treasury`, `withdraw_treasury` (timelocked or multisig — use Squads later; single admin on devnet).

Deliverables: program deployed to **devnet**, tests for win/loss/tie/stale-oracle/cap violations, IDL published.

## 3. Phase 2 — Backend services (~week 2–3)

- **Relayer**: receives a partially-built transaction (user is the fee payer's absent signer... standard pattern: user signs as authority, relayer adds fee payer and sends). Users never need SOL.
- **Keeper**: poll open positions; at expiry fetch Pyth price (via a read to the oracle account, or Pyth Hermes API for mid-window touch detection), submit `settle_position`. Incentive: small settlement bounty from the fee.
- **Pricing engine** (off-chain, the house math): given mode + range width / direction / duration → multiplier. Rule of thumb v1: multiplier ≈ `1 / implied_probability`, floored/capped by config. Log every quote; keep exposure limits per asset per expiry bucket so the treasury can't be wiped by one candle.
- **Auth**: Privy JWT verification → sessions; every API action tied to a wallet.
- **DB (Postgres)**: users, positions mirror, referrals (code → invited wallets), leaderboard views, quotes audit, config history.
- **Indexer**: websocket/webhook (Helius) on program events → update DB.

Deliverables: API deployed, keeper settling devnet positions end-to-end.

## 4. Phase 3 — Frontend: the console (~week 3–5)

This is where PIPS wins — do not skimp here.

- **Look**: dark canvas, **blue** brand palette (blue-300/500/700 accents like their shine gradient), card-neo panels, `tnum` tabular numerals, uppercase micro-labels with wide tracking.
- **ConsoleCanvas (R3F)**: a 3D handheld device — screen, D-pad/knob, 2–3 physical buttons. Buttons raycast-clickable; pressing plays a sound + haptic (mobile vibration) + springy press animation. This is the signature interaction.
- **Screens on the console "display"**:
  - Home: mode carousel (Range / UpDown / Lucky / Arcade).
  - Range: pick asset + duration → drag two knobs to set the band → band width maps live to a multiplier readout → BET button.
  - UpDown: pick up/down + magnitude → multiplier readout → BET.
  - Live chart of the chosen asset rendered on the console screen (lightweight-charts or a custom canvas line), with the active position's strike/band drawn on it.
  - Result moment: win → confetti + rising arpeggio; loss → low thud + screen shake. (Their "eargasm" is a real retention feature.)
- **Wallet**: Privy Solana embedded wallets; login = email/social → wallet created silently. Show balance in the header chip.
- **Onboarding**: deposit flow (show a QR / transfer address, or faucet on devnet), first-bet tutorial tour.
- **Referrals**: `?ref=CODE` link → stored on signup; referral page shows invited friends + their volume.
- **Leaderboard**: weekly PnL + streaks, fetched from the API.

Deliverables: playable app on devnet with real SOL bets.

## 5. Phase 4 — Lucky + Arcade (~week 5–6)

- **Lucky**: reels spin → random strike price (from a verifiable random value — Switchboard VRF or a commit-reveal on-chain) + multiplier → then behaves like an UpDown bet from there.
- **Arcade**: 2–3 off-chain skill mini-games (their separate games) with a shared points wallet; purely cosmetic to the betting core.

## 6. Phase 5 — Mainnet readiness (~week 6–8)

- Security: program audit (even a light review), treasury exposure caps, pause switch tested, relayer rate limits, keeper redundancy (two independent keepers).
- Legal: betting/multiplier model may be regulated — get a jurisdiction opinion before mainnet; geoblock if needed.
- Ops: mainnet RPC (paid Helius tier), Pyth feed monitoring, alerting on unsettled positions.
- Rollout: waitlist page (like PIPS) → staged access via invite codes.

## 7. Theme change — blue

- Define a single brand token set: `--color-brand-300/500/700` → blue scale, canvas stays near-black, text neutral. The existing shine-border pattern (`shineColor: [brand-300, brand-500, brand-700]`) carries the theme automatically.
- Replace all yellow accents (badge logo, button fills, win-confetti) with the blue scale; keep red/green only for loss/win semantics on the chart.

## 8. Repo layout

```
solana/
├─ program/          # Anchor program + tests
├─ backend/          # Hono API: relayer, keeper, pricing, indexer
├─ web/              # React + Vite + R3F console UI (blue theme)
└─ docs/             # this plan, overview, decisions
```

## 9. Key risks

1. **Treasury blowup** — one violent candle vs a fat range book → strict exposure caps per expiry bucket.
2. **Keeper failure** → positions stuck open → refund path + redundant keepers.
3. **Range "touch" semantics** — v1 settles only at expiry; decide touch rules before mainnet.
4. **Regulatory** — multiplier betting may need licensing; resolve before public mainnet.
5. **Frontend scope** — the 3D console is half the product; budget real time for it.
