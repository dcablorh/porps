# SOLGO

**Call the next tick.** A retro Android handheld that lets you call SOL/USD UP or DOWN; an Anchor program settles the round against the Pyth SOL/USD push feed on Solana devnet.

Play-money only. **PLAY credits have no cash value and cannot be bought or cashed out. 18+ only. This is not gambling and not financial advice.** Display convention: 1 PLAY = 0.001 devnet SOL.

**[Watch the 2:31 demo](https://www.youtube.com/watch?v=7mvaBmSXqcE)** · [Android APK](https://solgo-web.vercel.app/solgo.apk) · [Live site](https://solgo-web.vercel.app) · Byte watch: `https://solgo-relayer-sigma.vercel.app/byte/v1/runs/<runId>/watch`

| | |
| --- | --- |
| Android APK (hosted, currently 0.9.0) | https://solgo-web.vercel.app/solgo.apk |
| Demo video | https://www.youtube.com/watch?v=7mvaBmSXqcE |
| Live site | https://solgo-web.vercel.app |
| Relayer / Byte API | https://solgo-relayer-sigma.vercel.app |
| Byte spectator watch | `https://solgo-relayer-sigma.vercel.app/byte/v1/runs/<runId>/watch` (the `watchUrl` is also returned by `POST /byte/v1/start`) |
| Program (devnet) | [`FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E`](https://explorer.solana.com/address/FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E?cluster=devnet) |
| Pyth SOL/USD push feed | [`7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`](https://explorer.solana.com/address/7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE?cluster=devnet) |
| Source | [github.com/dcablorh/solgo](https://github.com/dcablorh/solgo) |

## TL;DR for judges

- **Working Mobile Wallet Adapter flow, from the APK.** Sideload [solgo.apk](https://solgo-web.vercel.app/solgo.apk). Connect with Phantom, Solflare, or Seed Vault (devnet). One funding transfer fills an ephemeral session wallet; after that, bets are signed on-device and the relayer pays the network fee. **End** sweeps the leftover balance back to the connected wallet.
- **Built for Solana Seeker and the dApp Store.** Android package `xyz.solgo.app`. MWA identity is `{ name: "SOLGO", uri: "https://solgo-web.vercel.app", icon: "favicon.ico" }`. The manifest declares the `solana-wallet` association so Android 11+ can see installed MWA wallets. The console is laid out for a tall phone (Seeker-sized 1080×2400 screenshots below). Haptics, tilt, sounds, Low-data mode, and an in-app updater ship in the app. We have sideloaded the APK on Android phones during development; **it has not been tested on a physical Seeker.**
- **Byte game API, live and on-chain.** `https://solgo-relayer-sigma.vercel.app/byte/v1` is a public HTTPS API. `POST /start` begins a run in one call. Actions are a closed list (`call_up`, `call_down`, `wait`, `cash_out`). Every response returns the full JSON state. Each call is an `open_position` on the same devnet program; the API sends `settle_position` itself. A spectator watch page and [the Byte spec](docs/byte/SOLGO-byte-spec.md) are included. The game is uploaded on Byte Arena.
- **Solana is the settlement layer, not a wrapper.** The program holds the stake in a treasury PDA and pays out only against a verified Pyth `PriceUpdateV2` published at or after expiry. Everything below is **devnet play money.**

## Screenshots

Captures are from Chrome at a Seeker-sized 1080×2400 viewport, not from a physical Seeker.

<p align="center">
  <img src="docs/screenshots/console-updown.png" alt="SOLGO Up/Down console at a Seeker-sized viewport" width="280">
  <img src="docs/screenshots/console-lucky.png" alt="SOLGO Lucky wheel on the same handheld" width="280">
  <img src="docs/screenshots/console-moonshot.png" alt="SOLGO Moonshot with leverage caps and a liquidation line" width="280">
</p>

Byte cover art used for the Arena listing: [docs/byte/cover-1200x630.png](docs/byte/cover-1200x630.png).

## How it works

The headline loop is Classic **Up / Down**: you call whether SOL/USD finishes above or below a strike over **30s, 60s, or 5m**. A win is capped at **1.90×**; the program takes its fee from winnings. The same handheld also includes Range, a Lucky commit–reveal wheel, capped Moonshot, a stake-free Arcade, and a ranks screen.

**Session play (the path the APK is built around):**

1. The player connects a wallet over **Mobile Wallet Adapter**.
2. They pick a session budget (0.1 / 0.25 / 0.5 / 1 devnet SOL) and approve **one** funding transfer to an ephemeral session key stored in **expo-secure-store** (Android Keystore-backed). The key is persisted before the transfer lands, so a crash cannot drop a funded address.
3. Each bet is signed locally by that session key. A relayer at [solgo-relayer-sigma.vercel.app](https://solgo-relayer-sigma.vercel.app) co-signs as fee payer (`C5nZ6RvvHQb5ua6R1Mw8Rwm9CQnKUvZAmAGhCt8u9Qmx`) and submits the transaction. The player does not spend SOL on network fees.
4. The program locks the stake in the treasury PDA and opens a `Position`.
5. After expiry, anyone may call `settle_position` once a Pyth price published at or after expiry is available. A separate keeper worker does this for the app; the Byte API does it on its own reads. If the oracle stays stale past a 300s grace window, `refund_expired` returns the stake.
6. **End session** sweeps leftover lamports back to the player's main wallet and then forgets the key.

If the relayer is down or underfunded, the app can submit the transaction directly and the fee is paid as usual.

```mermaid
flowchart LR
  Phone[Android Expo app] -->|MWA connect + one funding tx| Wallet[Phantom / Solflare / Seed Vault]
  Wallet -->|funds| Session[Session wallet in secure-store]
  Session -->|signs bets locally| Relayer
  Relayer["Relayer fee payer"] -->|co-sign and submit| Program
  Byte[Byte or any HTTP client] -->|POST /byte/v1/start, call, wait, cash-out| ByteAPI[Byte game API]
  ByteAPI -->|open_position / settle_position| Program
  Keeper[Settlement keeper] -->|settle or refund| Program
  Pyth[Pyth SOL/USD PriceUpdateV2] --> Program
  Program["Anchor program on devnet"] -->|payouts| Session
  ByteAPI --> Watch[Spectator watch page]
```

More detail: [docs/architecture.md](docs/architecture.md), [docs/program.md](docs/program.md), [docs/relayer.md](docs/relayer.md).

## How to try it in 2 minutes

1. On an Android phone, install a Mobile Wallet Adapter wallet (**Phantom** or **Solflare**) and switch it to **Devnet**.
2. Airdrop devnet SOL into that wallet from [https://faucet.solana.com](https://faucet.solana.com) (or your wallet's devnet faucet).
3. Sideload the APK: [https://solgo-web.vercel.app/solgo.apk](https://solgo-web.vercel.app/solgo.apk). If a previous SOLGO build is already installed, the in-app update banner (or Settings → APP VERSION) opens the same URL.
4. Open SOLGO, complete the 18+ and play-money acknowledgement, tap **Connect wallet**, approve SOLGO in the wallet, then **Start a session** and approve the single funding transfer.
5. Latch **UP** or **DOWN**, pick a stake and a 30s or 60s window, and press. There should be no second wallet popup. After settlement, open the signature on [Solana Explorer (devnet)](https://explorer.solana.com?cluster=devnet) if you want to inspect the instruction.
6. Tap **End** on the session pill. The leftover balance returns to your main wallet.

The website at [solgo-web.vercel.app](https://solgo-web.vercel.app) is a landing page and web preview. Wallet signing uses MWA, which exists on Android, not in a desktop browser.

## Solana Mobile features

- **Mobile Wallet Adapter** via `@wallet-ui/react-native-kit`, with a `solana-wallet` Android `<queries>` entry so wallet detection works on Android 11+.
- **Seed Vault, Phantom, and Solflare** are the intended signers. The authorize prompt shows the published identity (name `SOLGO`, URI `https://solgo-web.vercel.app`).
- **Devnet cluster** is selected in-app (localnet is also wired for development). Wallet-signed transactions use a finalized blockhash so wallet simulation accepts a devnet hash.
- **Session wallet** in `expo-secure-store`: one MWA transfer, then gasless play, then a sweep on End. On web, secure storage is unavailable, so a session is memory-only and the UI asks the player to End before leaving.
- **In-app updater.** The app fetches `https://solgo-web.vercel.app/version.json` (cache-busted, 10-minute throttle, skipped automatically in Low-data mode). A newer `versionCode` shows a banner that opens the APK URL. Settings has an APP VERSION card and a manual check.
- **Low-data mode** drops decorative chrome, mute sounds, skip tilt and auto update checks, and force the SVG console (no 3D).
- **Haptics** on lever, knobs, and keys (can be turned off).
- **Tilt** from the accelerometer is visual only: a few degrees of device and parallax, frozen while a finger is down, and off under Low-data or reduce-motion.
- **Sounds** are shipped (expo-audio cues for the lever, keys, win/loss, and wheel). They follow the sounds pref, stay quiet in Low-data, and respect the ringer / silent mode.
- **Optional 3D** lever, knobs, and Lucky wheel, compiled in only when `EXPO_PUBLIC_CONSOLE_3D=1` at build time (native only). The app falls back to SVG on Low-data, reduce-motion, or if 3D initialization fails.

## Byte integration

[Byte](https://app.bytearena.fun) is an AI streamer that plays games over HTTP. SOLGO's Byte API is hosted on the same relayer and settles **the same** devnet program. The game has been uploaded to Byte Arena.

- Starting a run is one call: `POST /byte/v1/start` `{ "callsign": "..." }` funds a fresh run wallet from a house wallet (default **200 PLAY**, 0.2 devnet SOL) and returns `apiKey`, `runId`, `watchUrl`, and the full state.
- The action list is closed and discrete: `call_up`, `call_down`, `wait`, `cash_out`. Stakes are 10 / 20 / 50 PLAY; windows are 30 or 60 seconds.
- Every response returns the full JSON state. `canCall` and `allowedActions` tell the agent what is legal.
- Auth is a **stateless HMAC apiKey** (`runId` + HMAC tag). The run's keypair is derived as HMAC(server secret, runId). There is no run database: state is rebuilt from the chain (position PDAs, open-instruction data, and `PositionSettled` events).
- The API sends `settle_position` itself when a state is read after expiry and a qualifying Pyth price exists. It does not depend on the app keeper. A run ends after 7 settled rounds, if the bankroll drops below 10 PLAY, on `cash_out`, or after 30 minutes. The wallet is then swept back to the house.
- Spectator JSON and HTML: `GET /byte/v1/runs/<runId>` and `.../watch` (Pyth line vs. the live market, strike, countdown, bankroll, round pips, explorer links).

**Spec to upload to Byte:** [docs/byte/SOLGO-byte-spec.md](docs/byte/SOLGO-byte-spec.md). Code: `services/relayer/src/byte`. Scripted devnet run: `services/relayer/scripts/byte-agent-e2e.ts`.

| Endpoint | Auth | What it does |
| --- | --- | --- |
| `POST /byte/v1/start` `{callsign}` | — | New run; returns `apiKey`, `runId`, `watchUrl`, full state |
| `GET /byte/v1/state` | Bearer apiKey | Full state JSON |
| `POST /byte/v1/call` `{direction: up\|down, stake: 10\|20\|50, seconds: 30\|60}` | Bearer apiKey | Place the round's on-chain call |
| `POST /byte/v1/wait` | Bearer apiKey | Wait up to ~4 s, then return state (settles when due) |
| `POST /byte/v1/cash-out` | Bearer apiKey | End the run and sweep |
| `GET /byte/v1/runs/<runId>` | public | Spectator JSON |
| `GET /byte/v1/runs/<runId>/watch` | public | Spectator HTML page |
| `GET /byte/v1/health` | public | House readiness (`ok`, `maxRounds`, `startPlay`) |
| `GET /byte/v1/cover.png` | public | Listing cover image |

Base URL: `https://solgo-relayer-sigma.vercel.app`.

## Tech stack

Expo 58, React Native, [Uniwind](https://uniwind.dev/), `@solana/kit`, `@wallet-ui/react-native-kit` (Mobile Wallet Adapter), `expo-secure-store`, `expo-haptics`, `expo-sensors`, `expo-audio`, optional `expo-gl` + Three.js, Anchor (Rust program in `app/anchor/programs/solgo`), Pyth `PriceUpdateV2` push feeds, Hono relayer on Vercel, pnpm.

## Repo layout

```
app/                         Expo app and Anchor program
  src/features/console/      Handheld shell, lever, knobs, tilt, 3D fallback
  src/features/session/      Ephemeral session wallet
  src/features/update/       In-app updater
  src/features/solgo/        Modes, MWA send path, Pyth, prefs
  anchor/programs/solgo/     On-chain program
  plugins/with-mwa-queries.js
services/relayer/            Fee sponsor, history, keeper worker, Byte API
  src/byte/                  /byte/v1 routes, HMAC keys, watch page
docs/                        Architecture, program, relayer
  screenshots/               Console captures used above
  byte/                      Byte spec and cover art
```

## Build from source

Keypairs stay **outside** the repository. Never commit them, and never commit `.env` files that hold secrets.

**App**

```bash
cd app
pnpm install
cp .env.example .env    # set EXPO_PUBLIC_RELAYER_URL, or leave it empty to pay fees yourself
# optional: EXPO_PUBLIC_CONSOLE_3D=1 to compile the Three.js lever / knobs / wheel (native only; rebuild after)
pnpm android            # dev client, device or emulator, wallet on devnet
npx expo export --platform android
```

**Relayer + keeper**

```bash
cd services/relayer
pnpm install --ignore-workspace
cp .env.example .env    # FEE_PAYER_KEYPAIR must point at a keypair file outside the repo; fund it with devnet SOL
pnpm start              # :8787 — /health, /v1/config, /v1/sponsor, /v1/history, /byte/v1/*
```

**Program smoke** (local validator or an RPC you pass in):

```bash
cd app
pnpm anchor:build
npx -y tsx anchor/scripts/smoke.ts
```

**Devnet checks** (spend a little real devnet SOL):

```bash
cd services/relayer
pnpm devnet:check                         # sponsored Up/Down and Range
npx tsx scripts/byte-agent-e2e.ts         # Byte API against live devnet
```

A local end-to-end path (validator, relayer, keeper, sponsored bets) is in [docs/relayer.md](docs/relayer.md#local-end-to-end-test).

## Security and limitations

- **Devnet only. Play money only.** PLAY credits have no cash value. There is no mainnet deployment in this project.
- **18+** acknowledgement, a play-money ack, and a daily loss limit chosen at onboarding are enforced in the **client**, not as on-chain rules. The console footer repeats **no cash value · 18+**.
- **Relayer trust.** The relayer pays fees and can refuse or fail to submit a transaction (rate limits, simulation failure, empty fee-payer balance). It is configured so it is the fee payer only and appears in **no** instruction account list, so it cannot be the bettor or a transfer source. Policy, compute caps, and the instruction allowlist are in [docs/relayer.md](docs/relayer.md). If it is unavailable, the app can send directly.
- **Treasury cover.** `open_position` is rejected if the treasury PDA cannot cover the position's max payout. A drained pool means new bets fail until it is topped up. This is play-money devnet SOL.
- **Session key.** The live key is in secure storage on Android. Ending the session is how funds return to the main wallet. Keep the phone unlocked policy in mind: the store uses `WHEN_UNLOCKED_THIS_DEVICE_ONLY`.
- **Keeper.** The hosted relayer is a Vercel function; `/health` reports the settlement keeper as a **separate worker**, not that function. Settlement itself is permissionless, and the Byte API settles its own runs.
- **Oracle.** Settlement rejects a price published before expiry, and a wide confidence interval is rejected at open. A dead feed can delay settlement until the 300s refund path.
- **Seeker.** Built for Seeker (MWA, Seed Vault, tall-phone console). Not yet run on a physical Seeker. Screenshots are viewport captures.
- **Optional 3D.** A native `expo-gl` crash cannot always be caught by the JS fallback; production builds can leave `EXPO_PUBLIC_CONSOLE_3D` off.

## Team

A student team in **Accra, Ghana** (Accra Technical University), entering the Dev3pack Global Hackathon **Solana** track, the **Best Seeker Mobile App** (Solana Mobile) track, and the **Byte** track.

- [Royale Alaka](https://github.com/RicheySon) (`RicheySon`) — [@RoyaleAlaka](https://x.com/RoyaleAlaka) — backend, web, and blockchain
- [dcablorh](https://github.com/dcablorh) — repository and handheld / visual work

## License

Apache License 2.0 (see `app/LICENSE`).
