# SOLGO

**Call the next tick.** A play-money price-prediction handheld for [Solana Seeker](https://solanamobile.com/), settled by Pyth on Solana devnet.

You pick a call, stake PLAY credits, and a live Pyth price decides the round a few seconds or minutes later. Network fees can be sponsored. Positions settle themselves. **PLAY credits have no cash value and cannot be bought or cashed out. 18+ only. This is not gambling and not financial advice.** Display convention: 1 PLAY = 0.001 devnet SOL.

<p align="center">
  <img src="docs/screenshots/console-updown.png" alt="SOLGO Up/Down console at a Seeker-sized viewport" width="280">
  <img src="docs/screenshots/console-lucky.png" alt="SOLGO Lucky wheel on the same handheld" width="280">
  <img src="docs/screenshots/console-moonshot.png" alt="SOLGO Moonshot with leverage caps and a liquidation line" width="280">
</p>

Captures are from Chrome at the Seeker 1080×2400 viewport, not from a physical Seeker. The Android APK has been built and signed; it has not yet been installed or smoke-tested on a phone or a Seeker.

## What it is

SOLGO is a short-expiry price game. The program holds the stake, reads a verified Pyth `PriceUpdateV2` account at settlement, and pays out from a treasury PDA (or returns the stake if the oracle is stale). The phone UI is a handheld console: a mode knob, a direction lever, a stake dial, and a PRESS key.

It runs on **devnet only** today.

## The five modes

| Mode | What you do |
| --- | --- |
| **Up / Down** | Call whether the price finishes above or below a strike. Up to 1.90×. Windows of 30s, 60s or 5m. |
| **Range** | Call that the price stays inside a band you set. The multiplier tightens as the band narrows. |
| **Lucky** | A commit–reveal spin. You commit a hash, the program mixes in a later slot hash, and the wheel lands on a strike offset and a multiplier from a fixed 16-slot table. Minimum duration 60s; an unrevealed spin is forfeited. |
| **Moonshot** | Leveraged long or short at 2 / 5 / 10 / 25, with hard payout caps (3× / 4× / 6× / 10×). Liquidated when ≤10% of the stake remains; early settle only then. |
| **Arcade** | Two offline skill games, Tick Sniper and Candle Recall. No stake, no on-chain call. High scores and season points stay on the device. |

## Why mobile

SOLGO is built for a phone in the hand, not a desktop trading screen.

- **Mobile Wallet Adapter.** Sign with Seed Vault on Seeker or Saga, or any MWA wallet, on devnet.
- **A haptic console.** The deck is meant to be used: latch the lever, click the knobs, press the bar. Haptics follow those gestures and can be turned off.
- **Gas-free play.** A relayer co-signs as fee payer after the wallet has signed, so a player needs **0 SOL for network fees**. The stake is still the player's play-money SOL. Without the relayer, the wallet pays the fee as usual.

The low-data shell drops decorative chrome when the player asks for it.

## Ghana angle

We are a Ghana student team, entering the Dev3pack **Ghana local track** and the **Solana Mobile** track.

The **Harmattan Season** leaderboard ranks wallets by net PLAY, aggregated from `PositionOpened` and `PositionSettled` events. **GH₵ is display-only and labelled indicative.** PLAY credits have no cash value; when no indicative rate is configured, the UI shows `≈ GH₵ —` rather than inventing a number. Sponsored fees matter here: a new player should not have to buy SOL for gas just to try a round.

## Architecture

```mermaid
flowchart LR
  App[Expo app] -->|sign via MWA| Wallet[Mobile wallet]
  Wallet -->|signed tx| Relayer
  Relayer["Relayer (Vercel)"] -->|co-sign as fee payer and submit| Program
  Keeper[Settlement keeper] -->|settle or refund| Program
  Pyth[Pyth PriceUpdateV2] --> Program
  Program["solgo program on devnet"] -->|events| Relayer
  Relayer -->|history and ranks| App
```

- **App** (`app/`): Expo 58 / React Native, MWA, the console and the mode screens.
- **Relayer** (`services/relayer`): Hono service on Vercel. It accepts only solgo instructions, enforces compute and rate limits, co-signs, and submits. It also serves history and the season leaderboard. The settlement keeper is **not** this serverless function; it is a separate worker.
- **Keeper**: watches open positions and calls `settle_position` (or `refund_expired`) once a Pyth price published at or after expiry is available. It also liquidates Moonshots early and forfeits unrevealed Lucky spins.
- **Program** (`app/anchor/programs/solgo`): positions, treasury PDA, pricing caps, permissionless settlement. See [docs/program.md](docs/program.md).
- **Pyth**: sponsored SOL/USD (and BTC/USD) push feeds. Settlement rejects a price published before expiry, and rejects a wide confidence interval at open.

More detail: [docs/architecture.md](docs/architecture.md) and [docs/relayer.md](docs/relayer.md).

## Safety

On-chain, not just in the UI:

- Strike, band, multiplier, leverage and duration are bounded in the program. Out-of-range opens are rejected.
- The treasury must cover a position's max payout at open.
- Lucky is commit–reveal: `sha256(secret ‖ user ‖ nonce)` is stored first; the reveal must match, wait at least one slot, and land inside a 30s window.
- Positions close on settle or refund, and rent returns to the player.
- Stale-oracle rounds can be refunded after a 300s grace window.

In the app: an 18+ gate, a play-money acknowledgement, and a daily loss limit the player chooses at onboarding (enforced in the client, not as an on-chain rule). Every console footer repeats **no cash value · 18+**.

## Byte plays SOLGO (AI agent track)

[Byte](https://app.bytearena.fun) is an AI streamer that plays games live over HTTP. SOLGO has a Byte game API, so Byte can play Classic UP/DOWN against the real devnet program while it narrates.

- **Every move is on-chain.** `POST /byte/v1/start` creates a fresh run wallet and funds it from a house wallet with 200 PLAY (0.2 devnet SOL), in a transaction with a memo. Each `call_up` or `call_down` is an `open_position` on program `FuFawPY…7YuB9E`. Strike = the live Pyth SOL/USD oracle price.
- **It settles itself.** Settlement is permissionless, so the API sends `settle_position` itself when the state is read after expiry and a Pyth price published after expiry exists. It doesn't depend on our keeper. When the run ends (7 rounds, bust, cash out, or 30 min), the wallet is swept back to the house.
- **No database.** The run key is derived as HMAC(server secret, runId), and the state is rebuilt from the chain on every read: the position PDAs `[position, runWallet, round]`, plus the open-tx instruction data and the `PositionSettled` events. That makes reads side-effect-free from the agent's point of view, repeated calls safe (the round number is the PDA nonce, so a duplicate open fails), and the end of a run sticky.
- **Spectator screen.** `/byte/v1/runs/<runId>/watch` is the stream iframe. It shows the Pyth line against the live market, the strike and the countdown, the bankroll, the round pips, and an explorer link for every open and settle.
- **Spec for Byte:** [docs/byte/SOLGO-byte-spec.md](docs/byte/SOLGO-byte-spec.md). Code: `services/relayer/src/byte`. Local end-to-end run against devnet: `services/relayer/scripts/byte-agent-e2e.ts`.

| Endpoint | |
| --- | --- |
| `POST /byte/v1/start` `{callsign}` | new run, returns `apiKey`, `runId`, `watchUrl` and the full state |
| `GET /byte/v1/state` (Bearer apiKey) | full state JSON |
| `POST /byte/v1/call` `{direction: up\|down, stake: 10\|20\|50, seconds: 30\|60}` | place the round's call |
| `POST /byte/v1/wait` | let up to ~4 s pass, then return the state (settles when due) |
| `POST /byte/v1/cash-out` | end the run and sweep |
| `GET /byte/v1/runs/<runId>` / `/watch` | public spectator JSON / HTML |

## Links

| | |
| --- | --- |
| Program (devnet) | [`FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E`](https://explorer.solana.com/address/FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E?cluster=devnet) |
| Web | https://solgo-web.vercel.app |
| Android APK | https://solgo-web.vercel.app/solgo.apk |
| Relayer health | https://solgo-relayer-sigma.vercel.app/health |
| Source | This repository (MIT, see `app/LICENSE`) |

## Run locally and test

Keypairs stay **outside** the repo. Never commit them.

**App**

```bash
cd app
pnpm install
cp .env.example .env    # set EXPO_PUBLIC_RELAYER_URL, or leave it empty to pay fees yourself
pnpm android            # dev client, device or emulator, wallet on devnet
npx expo export --platform android
```

**Relayer + keeper**

```bash
cd services/relayer
pnpm install --ignore-workspace
cp .env.example .env    # FEE_PAYER_KEYPAIR points outside the repo; fund it with devnet SOL
pnpm start              # :8787 — /health, /v1/config, /v1/sponsor, /v1/history
```

**Program smoke** (local validator or an RPC you pass in):

```bash
cd app
pnpm anchor:build
npx -y tsx anchor/scripts/smoke.ts
```

**Devnet gasless check** (spends a little real devnet SOL; opens a sponsored Up/Down and Range and waits for the keeper):

```bash
cd services/relayer
pnpm devnet:check
```

A local end-to-end path (validator, relayer, keeper, sponsored bets) is in [docs/relayer.md](docs/relayer.md#local-end-to-end-test).

## Roadmap

- **Phoenix perps**, when that market is available on devnet, as a later mode — not in this build.
- **Sounds.** The console has a mute key and a preference; audio itself is not shipped yet.
- **Mainnet**, only with real risk controls: a production key ceremony, a funded insurance budget, tighter loss limits, and a decision about whether PLAY stays play-money. We will not flip a switch and call it done.

## The team

A Ghana student team, building for Seeker and for the Dev3pack Ghana local track.

- [dcablorh](https://github.com/dcablorh) — repository
- [Royale Alaka](https://github.com/RicheySon) (`RicheySon`) — program, app, relayer and console work on this branch

University and academic details are on our Dev3pack profiles.

## License

MIT (see `app/LICENSE`).
