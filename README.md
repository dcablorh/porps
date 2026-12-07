# Porps

**Call crypto up or down.** Porps is a phone-first prediction market: rolling 1 hour and 15 minute up/down rounds on SOL, BTC and ETH. Each round opens at the live Pyth price, trades on a [pm-AMM](markets/docs/why-pm-amm.md) pool, and settles from Pyth when the clock runs out. Open the site in a browser and a burner wallet with 1,000 mock USDC (devnet test USDC) is ready — no install, no exchange account.

Devnet only, play money only. **mUSDC has no cash value and cannot be bought or cashed out. Not financial advice.**

Live app: **https://porps-markets.vercel.app**

## Who it is for

Porps is built by a student team in Accra, Ghana. Short up/down calls are how people already talk about crypto prices — will SOL be higher in an hour? — but most products that let you act on that are perpetual-futures screens or casino-style house games, and they assume you already have an exchange account or a funded wallet. From Accra, that setup is a high bar for someone who just wants to make a small, time-boxed call on a price they already watch on their phone. Porps is a phone-first web app: open the site, a burner wallet with 1,000 mock USDC (devnet test USDC, no cash value) is ready, and a round is already on. The app is not geofenced to Ghana; anyone can use it. We are not claiming users in Ghana or elsewhere yet. The live build is still on Solana devnet.

## How a round works

1. **Open.** On every hour (and every 15 minutes when the keeper wallet holds more than 2 SOL), the keeper reads the Pyth print for each asset, rejects prints older than 3 minutes, and opens a pm-AMM market named like `BTC ≥ $91234.56 · Dec 05 10:00 UTC · 1h`. The strike is that Pyth price. It seeds 200 mUSDC of liquidity (100 for 15 minute rounds) at 50/50. Market ids are derived from the window, so a second keeper cannot open a duplicate. For SOL and BTC, the open goes through `porps_resolver`, which reads the strike on chain and makes the authority PDA the market authority. For ETH, the keeper is the authority and writes an SPL Memo audit record with the create transaction.
2. **Trade.** Players buy UP or DOWN shares with mUSDC. A winning share pays 1.00 mUSDC. Trading halts 60 seconds before close. The next round is shown as **Up next** but cannot be traded until it opens.
3. **Settle.** After close, settlement uses a Pyth print published at or after close. **Up wins if the settle price is at or above the strike**, otherwise Down wins. The keeper withdraws its liquidity first. For SOL and BTC, anyone can then call `porps_resolver`'s permissionless `resolve`, which checks the print on chain and writes an Audit PDA. For ETH, and if the resolver path is not available, the keeper calls `resolveMarket` with a memo holding the feed account, feed ID, raw price, exponent, confidence and publish time. If no print arrives within 10 minutes on that fallback path, it uses the latest print and marks the record late.
4. **Claim.** Winners claim from **My positions**. Every resolved round has a receipt page.

## Why Solana

- Short binary markets need liquidity that shrinks as expiry approaches. We use [pm-AMM](markets/docs/why-pm-amm.md) (Paradigm's uniform AMM for prediction markets, deployed on Solana by Predict) for that. An order book or a fixed-depth AMM does not fit a 15-minute window as well. We did not write that AMM; we built the product on it.
- Strikes and settlement come from Pyth's on-chain `PriceUpdateV2` push accounts, not from a price we type in.
- 15-minute and 1-hour rolling markets create, deposit, trade, resolve and claim many times an hour. That is only practical when fees are small and confirmation is fast.
- `porps_resolver` uses a program-derived address as the pm-AMM market authority, so the keeper cannot pick the outcome. Resolve is permissionless. The Audit PDA is on chain and shown on the receipt.

## What's live on devnet

| | |
| --- | --- |
| Live app | **https://porps-markets.vercel.app** |
| Markets | https://porps-markets.vercel.app/#/markets |
| Live traction (read from chain) | https://porps-markets.vercel.app/#/stats |
| pm-AMM program (devnet) | [`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`](https://explorer.solana.com/address/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet) |
| Porps keeper wallet (creates and resolves every market) | [`AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre`](https://explorer.solana.com/address/AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre?cluster=devnet) |
| Pyth push feeds (devnet) | SOL/USD [`7UVimf…jLiE`](https://explorer.solana.com/address/7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE?cluster=devnet) · BTC/USD [`4cSM2e…PSPo`](https://explorer.solana.com/address/4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo?cluster=devnet) · ETH/USD [`42amVS…FX6XC`](https://explorer.solana.com/address/42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC?cluster=devnet) |
| Mock USDC mint (devnet test USDC, no cash value) | [`3WQ8hC…MEWZ`](https://explorer.solana.com/address/3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ?cluster=devnet) |
| porps_resolver (devnet) | [`7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s`](https://explorer.solana.com/address/7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s?cluster=devnet) |
| Resolver authority PDA | [`BY3pVhcGGKR1euNj9xP1K6guqMdpCgYtckxqQKwR2gym`](https://explorer.solana.com/address/BY3pVhcGGKR1euNj9xP1K6guqMdpCgYtckxqQKwR2gym?cluster=devnet) |
| Wallets | Burner (zero-setup, in the browser) or any Solana wallet the browser has installed, via wallet-standard. Solflare is listed first. Phantom is also listed. Android and Seeker use Mobile Wallet Adapter. Mobile deep links open the site in Solflare or Phantom. Deposit mUSDC, buy, and claim on devnet. |
| Phoenix book (mainnet, labeled) | Live SOL/BTC/ETH mid and spread from [Phoenix Eternal](https://www.phoenix.trade) on the ticker and trade screen. Shown next to the Pyth price. Not used to settle rounds. Endpoint: `/api/phoenix`. |

## Try it in 2 minutes

1. Open **https://porps-markets.vercel.app** on a phone or desktop browser.
2. A burner wallet is created in this browser and funded with 1,000 mock USDC (devnet test USDC, no cash value) plus a small, capped devnet SOL drip for fees. Nothing to install. Or open the wallet menu and connect **Solflare**, Phantom, or any other detected Solana wallet (devnet). On a phone you can also open the site inside Solflare or Phantom.
3. Open **Markets**, pick a live SOL, BTC or ETH round, press **Up** or **Down**, and confirm the quote (shares, price, fee and payout are shown first). The ticker also shows a live Phoenix Eternal mainnet mid and spread, labeled mainnet and not used to settle the round.
4. After the round closes, open **My positions** and claim if you won. Every resolved round has a receipt you can check against Pyth and the on-chain audit.

## Architecture

```
Browser (burner or connected wallet)  --swap / claim-->  pm-AMM program (devnet)
        |                                         ^
        |                                    CPI resolve
        v                                         |
  markets/web on Vercel  --tick-->  porps_resolver (PDA is market authority)
        |                                         ^
        |                                   Pyth PriceUpdateV2
  /api/keeper (same code as markets/keeper)
        |
        +-- opens SOL/BTC rounds through porps_resolver
        +-- opens ETH rounds as keeper-authority (feed has been seen stale)
        +-- withdraws LP, then settles; winners claim from the site
```

Code: [`markets/keeper`](markets/keeper), [`markets/web`](markets/web), [`markets/resolver`](markets/resolver), [`markets/docs/why-pm-amm.md`](markets/docs/why-pm-amm.md). Environment templates: [`markets/web/.env.example`](markets/web/.env.example), [`markets/keeper/.env.example`](markets/keeper/.env.example), [`markets/resolver/.env.example`](markets/resolver/.env.example).

## Trust model

pm-AMM resolution is authority-only. On Porps, that authority depends on how the market was opened.

- **SOL and BTC (resolver path).** The market authority is the `porps_resolver` PDA [`BY3pVhc…R2gym`](https://explorer.solana.com/address/BY3pVhcGGKR1euNj9xP1K6guqMdpCgYtckxqQKwR2gym?cluster=devnet). The keeper cannot pick the outcome. Resolve is permissionless and only accepts a fully verified Pyth `PriceUpdateV2` for the market's feed, inside the settle window, within the confidence cap. The program writes an Audit PDA. The receipt screen re-reads it and checks that the feed matches, that the settle transaction called `porps_resolver`, that the print is in the window, and that the outcome matches the on-chain result.
- **ETH, and any market opened before the resolver was live.** The authority is the keeper wallet [`AoZNpDaj…TWre`](https://explorer.solana.com/address/AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre?cluster=devnet). You trust it to report the Pyth price honestly. Open and resolve records are SPL Memo instructions inside the same transaction as the pm-AMM instruction. The receipt re-reads them and checks the feed, the signer, the publish time (or flags it late), and the at-or-above rule against the on-chain result. Anyone can compare the recorded price with Pyth's public history for that publish time.

## What's new in this hackathon (Dec 1 to 8)

This entry is **Porps Markets**, a new product in this repo. It is not a reskin of the earlier console.

**Already submitted (Dev3pack, November 2026).** The handheld Porps / SOLGO console (Android APK, Mobile Wallet Adapter session play, house-treasury program [`FuFawPY3…`](https://explorer.solana.com/address/FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E?cluster=devnet), Byte arena API) was submitted to the Dev3pack Global Hackathon on 29 November 2026. That build stays in this repository and is described in the second half of this README. It is not the product we are entering in the Solana Perps & Prediction Markets hackathon.

**New in this hackathon.** Everything under [`markets/`](markets). Git log on that path starts on 5 December 2026 with commit `59ae762` ("rolling SOL up/down market keeper on pm-AMM with a Pyth resolver and memo audit records"). Work from 1 to 4 December in this repo is the earlier console site and device art, not the markets app.

| | Earlier console (Dev3pack, Nov) | New: Porps Markets (this hackathon) |
| --- | --- | --- |
| Market type | Single-player up/down bets of 30s to 5m against a house treasury | Shared binary markets per asset and window, priced by a pm-AMM pool that anyone trades against |
| Assets | SOL | SOL, BTC, ETH (config-driven; only Pyth devnet feeds verified fresh are listed; BNB and XRP chips stay hidden) |
| Rounds | Per bet | Rolling 1 hour rounds, plus 15 minute rounds when the keeper wallet holds more than 2 SOL |
| Pricing | Fixed 1.90× cap | Live odds from the pool, 2% fee on the mUSDC leg, price impact shown before you confirm |
| Wallet | Mobile Wallet Adapter on Android | Burner wallet in the browser (zero-setup, auto-funded with 1,000 mUSDC and a capped devnet SOL drip), or any Solana wallet via wallet-standard (Solflare listed first, plus Phantom and any installed standard wallet). Android and Seeker also get Mobile Wallet Adapter. Mobile deep links open the site in Solflare or Phantom. |
| Settlement | Anchor program reads Pyth | SOL and BTC rounds are opened and settled through [`porps_resolver`](markets/resolver) (`7JpuEK24…`). A PDA is the market authority. Resolve is permissionless and writes an Audit PDA. The receipt re-checks it. ETH rounds still use the keeper-authority path with a memo audit, because the ETH feed has been seen stale. |
| Traction | None | Users, trades, volume and fees, read from chain. Team test wallets are left out. |

What landed on 5 December, from the `feat/markets` git log:

- Rolling keeper and the first web app: shared Up/Down markets, burner wallets, live odds, a pre-close trading halt, positions and claims, and a memo audit (`59ae762`, `8bbaeb2`).
- On-chain traction at `/api/stats` and `/stats` (`fa740cd`, `e976916`, `7a67acb`, `42c3caf`).
- SOL, BTC and ETH on verified fresh Pyth feeds (`c136a4b`).
- The six Designer screens wired to live devnet data (`9a45cd9`, `93c10dc`).
- `porps_resolver` (Anchor program and TypeScript client), then keeper and web integration (`8e01327`, `78c5ef5`, `8f7a48d`, `83b2de1`). The program is live on devnet at `7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s`, with the keeper as admin and SOL and BTC allowlisted.
- Gas drip caps: one drip per wallet and per IP per 24 hours, plus hourly and daily caps (`609c979`).
- Rename from SOLGO to Porps (`f8fc8bf`). Program IDs and the Android package of the earlier console were kept.
- Wallet-standard connect on the markets site: Solflare (listed first), Phantom, and any other installed Solana wallet, plus Mobile Wallet Adapter on Android/Seeker and Solflare/Phantom mobile deep links. The burner stays the zero-setup path.
- Live Phoenix Eternal mainnet SOL/BTC/ETH mid and spread on the ticker and trade screen, clearly labeled mainnet and not used to settle Porps rounds (those still use Pyth on devnet).

## Run it

```bash
# web app (Vite + React) and its API functions
cd markets/web && npm install && npm run dev        # http://localhost:5173; /api/* runs on Vercel
npm run typecheck

# keeper (opens and settles markets on devnet)
cd markets/keeper && npm install && npm run typecheck
solana-keygen new -o /path/outside/repo/builder.json   # fund it with devnet SOL
BUILDER_KEYPAIR=/path/outside/repo/builder.json npx tsx src/index.ts          # loop every 15s
BUILDER_KEYPAIR=/path/outside/repo/builder.json npx tsx src/index.ts --once   # one tick
ASSETS=SOL,BTC npx tsx src/index.ts                                           # choose assets

# resolver program (SBPFv3; Devnet Agave 4.x rejects SBPFv0)
cd markets/resolver && npm install && npm run build:test && npm test && npm run typecheck
# needs Solana CLI 4.3+ (this box: /home/box/solana-sdk-4/solana-release/bin)
# cargo build-sbf --arch v3 --tools-version v1.57
npm run build
npm run deploy:devnet
```

The keeper runs in two places: a long-lived process, and the `/api/keeper` function that the web app pings while someone has Porps open. Both share the same code (`markets/web/scripts/sync-keeper.sh` copies it), and the deterministic market ids keep them from opening duplicates.

Environment variables for the Vercel project (set as **sensitive**, never committed): `PORPS_BUILDER_KEY` (keeper wallet, base58), `PORPS_SPONSOR_KEY` (gas-drip wallet, base58). Optional: `PORPS_INTERNAL_WALLETS` (team test wallets left out of stats), `RPC_URL`, `ASSETS`, `PORPS_RESOLVER`, `PYTH_HERMES_URL`. Templates: `markets/web/.env.example` and `markets/keeper/.env.example`.

## How Porps counts traction

Each trade pays 1% of its mUSDC leg to the market creator, which is the keeper's mUSDC account (or the resolver authority ATA for markets opened through `porps_resolver`). `/api/stats` reads that history, parses each trade (trader, side, amount, fee, market), maps the market to its asset and horizon by name, and leaves out keeper transactions and team test wallets. Nothing on the Stats page is a placeholder.

---

# The Porps console (earlier build)

The rest of this README covers the handheld console built before this hackathon. Its live deployments still use their original URLs, labeled "legacy URL" below.

| | |
| --- | --- |
| Demo video (console) | https://www.youtube.com/watch?v=e9lHZBZPu_4 |
| Console program (devnet, Anchor) | [`FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E`](https://explorer.solana.com/address/FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E?cluster=devnet) |
| Console site, APK and relayer | legacy URLs, linked below |

### TL;DR for judges

- **Working Mobile Wallet Adapter flow, from the APK.** Sideload [the console APK (legacy URL)](https://solgo-web.vercel.app/solgo.apk). Connect with Phantom, Solflare, or Seed Vault (devnet). One funding transfer fills an ephemeral session wallet; after that, bets are signed on-device and the relayer pays the network fee. **End** sweeps the leftover balance back to the connected wallet.
- **Built for Solana Seeker and the dApp Store.** Android package `xyz.solgo.app` (kept so installed builds keep updating). MWA identity name is `Porps`, pointing at the console site. The manifest declares the `solana-wallet` association so Android 11+ can see installed MWA wallets. The console is laid out for a tall phone (Seeker-sized 1080×2400 screenshots below). Haptics, tilt, sounds, Low-data mode, and an in-app updater ship in the app. We have sideloaded the APK on Android phones during development; **it has not been tested on a physical Seeker.**
- **Byte game API, live and on-chain.** The relayer's `/byte/v1` path (legacy URL `solgo-relayer-sigma.vercel.app`) is a public HTTPS API. `POST /start` begins a run in one call. Actions are a closed list (`call_up`, `call_down`, `wait`, `cash_out`). Every response returns the full JSON state. Each call is an `open_position` on the same devnet program; the API sends `settle_position` itself. A spectator watch page and [the Byte spec](docs/byte/porps-byte-spec.md) are included. The game is uploaded on Byte Arena.
- **Solana is the settlement layer, not a wrapper.** The program holds the stake in a treasury PDA and pays out only against a verified Pyth `PriceUpdateV2` published at or after expiry. Everything below is **devnet play money.**

### Screenshots

Captures are from Chrome at a Seeker-sized 1080×2400 viewport, not from a physical Seeker.

<p align="center">
  <img src="docs/screenshots/console-updown.png" alt="Porps Up/Down console at a Seeker-sized viewport" width="280">
  <img src="docs/screenshots/console-lucky.png" alt="Porps Lucky wheel on the same handheld" width="280">
  <img src="docs/screenshots/console-moonshot.png" alt="Porps Moonshot with leverage caps and a liquidation line" width="280">
</p>

Byte cover art used for the Arena listing: [docs/byte/cover-1200x630.png](docs/byte/cover-1200x630.png).

### How it works

The headline loop is Classic **Up / Down**: you call whether SOL/USD finishes above or below a strike over **30s, 60s, or 5m**. A win is capped at **1.90×**; the program takes its fee from winnings. The same handheld also includes Range, a Lucky commit–reveal wheel, capped Moonshot, a stake-free Arcade, and a ranks screen.

**Session play (the path the APK is built around):**

1. The player connects a wallet over **Mobile Wallet Adapter**.
2. They pick a session budget (0.1 / 0.25 / 0.5 / 1 devnet SOL) and approve **one** funding transfer to an ephemeral session key stored in **expo-secure-store** (Android Keystore-backed). The key is persisted before the transfer lands, so a crash cannot drop a funded address.
3. Each bet is signed locally by that session key. A relayer at [the relayer (legacy URL)](https://solgo-relayer-sigma.vercel.app) co-signs as fee payer (`C5nZ6RvvHQb5ua6R1Mw8Rwm9CQnKUvZAmAGhCt8u9Qmx`) and submits the transaction. The player does not spend SOL on network fees.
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

### How to try it in 2 minutes

1. On an Android phone, install a Mobile Wallet Adapter wallet (**Phantom** or **Solflare**) and switch it to **Devnet**.
2. Airdrop devnet SOL into that wallet from [https://faucet.solana.com](https://faucet.solana.com) (or your wallet's devnet faucet).
3. Sideload the APK: [console APK (legacy URL)](https://solgo-web.vercel.app/solgo.apk). If a previous Porps build is already installed, the in-app update banner (or Settings → APP VERSION) opens the same URL.
4. Open Porps, complete the 18+ and play-money acknowledgement, tap **Connect wallet**, approve Porps in the wallet, then **Start a session** and approve the single funding transfer.
5. Latch **UP** or **DOWN**, pick a stake and a 30s or 60s window, and press. There should be no second wallet popup. After settlement, open the signature on [Solana Explorer (devnet)](https://explorer.solana.com?cluster=devnet) if you want to inspect the instruction.
6. Tap **End** on the session pill. The leftover balance returns to your main wallet.

The website at [the console site (legacy URL)](https://solgo-web.vercel.app) is a landing page and web preview. Wallet signing uses MWA, which exists on Android, not in a desktop browser.

### Solana Mobile features

- **Mobile Wallet Adapter** via `@wallet-ui/react-native-kit`, with a `solana-wallet` Android `<queries>` entry so wallet detection works on Android 11+.
- **Seed Vault, Phantom, and Solflare** are the intended signers. The authorize prompt shows the published identity (name `Porps`, URI: the console site).
- **Devnet cluster** is selected in-app (localnet is also wired for development). Wallet-signed transactions use a finalized blockhash so wallet simulation accepts a devnet hash.
- **Session wallet** in `expo-secure-store`: one MWA transfer, then gasless play, then a sweep on End. On web, secure storage is unavailable, so a session is memory-only and the UI asks the player to End before leaving.
- **In-app updater.** The app fetches the console site's `/version.json` (cache-busted, 10-minute throttle, skipped automatically in Low-data mode). A newer `versionCode` shows a banner that opens the APK URL. Settings has an APP VERSION card and a manual check.
- **Low-data mode** drops decorative chrome, mute sounds, skip tilt and auto update checks, and force the SVG console (no 3D).
- **Haptics** on lever, knobs, and keys (can be turned off).
- **Tilt** from the accelerometer is visual only: a few degrees of device and parallax, frozen while a finger is down, and off under Low-data or reduce-motion.
- **Sounds** are shipped (expo-audio cues for the lever, keys, win/loss, and wheel). They follow the sounds pref, stay quiet in Low-data, and respect the ringer / silent mode.
- **Optional 3D** lever, knobs, and Lucky wheel, compiled in only when `EXPO_PUBLIC_CONSOLE_3D=1` at build time (native only). The app falls back to SVG on Low-data, reduce-motion, or if 3D initialization fails.

### Byte integration

[Byte](https://app.bytearena.fun) is an AI streamer that plays games over HTTP. Porps's Byte API is hosted on the same relayer and settles **the same** devnet program. The game has been uploaded to Byte Arena.

- Starting a run is one call: `POST /byte/v1/start` `{ "callsign": "..." }` funds a fresh run wallet from a house wallet (default **200 PLAY**, 0.2 devnet SOL) and returns `apiKey`, `runId`, `watchUrl`, and the full state.
- The action list is closed and discrete: `call_up`, `call_down`, `wait`, `cash_out`. Stakes are 10 / 20 / 50 PLAY; windows are 30 or 60 seconds.
- Every response returns the full JSON state. `canCall` and `allowedActions` tell the agent what is legal.
- Auth is a **stateless HMAC apiKey** (`runId` + HMAC tag). The run's keypair is derived as HMAC(server secret, runId). There is no run database: state is rebuilt from the chain (position PDAs, open-instruction data, and `PositionSettled` events).
- The API sends `settle_position` itself when a state is read after expiry and a qualifying Pyth price exists. It does not depend on the app keeper. A run ends after 7 settled rounds, if the bankroll drops below 10 PLAY, on `cash_out`, or after 30 minutes. The wallet is then swept back to the house.
- Spectator JSON and HTML: `GET /byte/v1/runs/<runId>` and `.../watch` (Pyth line vs. the live market, strike, countdown, bankroll, round pips, explorer links).

**Spec to upload to Byte:** [docs/byte/porps-byte-spec.md](docs/byte/porps-byte-spec.md). Code: `services/relayer/src/byte`. Scripted devnet run: `services/relayer/scripts/byte-agent-e2e.ts`.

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

Base URL: the relayer deployment (legacy URL https://solgo-relayer-sigma.vercel.app).

### Tech stack

Expo 58, React Native, [Uniwind](https://uniwind.dev/), `@solana/kit`, `@wallet-ui/react-native-kit` (Mobile Wallet Adapter), `expo-secure-store`, `expo-haptics`, `expo-sensors`, `expo-audio`, optional `expo-gl` + Three.js, Anchor (Rust program in `app/anchor/programs/solgo`, crate name kept), Pyth `PriceUpdateV2` push feeds, Hono relayer on Vercel, pnpm.

### Repo layout

```
app/                         Expo app and Anchor program
  src/features/console/      Handheld shell, lever, knobs, tilt, 3D fallback
  src/features/session/      Ephemeral session wallet
  src/features/update/       In-app updater
  src/features/porps/       Modes, MWA send path, Pyth, prefs
  anchor/programs/solgo/ (Anchor crate name kept)     On-chain program
  plugins/with-mwa-queries.js
services/relayer/            Fee sponsor, history, keeper worker, Byte API
  src/byte/                  /byte/v1 routes, HMAC keys, watch page
docs/                        Architecture, program, relayer
  screenshots/               Console captures used above
  byte/                      Byte spec and cover art
```

### Build from source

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

### Security and limitations

- **Devnet only. Play money only.** PLAY credits have no cash value. There is no mainnet deployment in this project.
- **18+** acknowledgement, a play-money ack, and a daily loss limit chosen at onboarding are enforced in the **client**, not as on-chain rules. The console footer repeats **no cash value · 18+**.
- **Relayer trust.** The relayer pays fees and can refuse or fail to submit a transaction (rate limits, simulation failure, empty fee-payer balance). It is configured so it is the fee payer only and appears in **no** instruction account list, so it cannot be the bettor or a transfer source. Policy, compute caps, and the instruction allowlist are in [docs/relayer.md](docs/relayer.md). If it is unavailable, the app can send directly.
- **Treasury cover.** `open_position` is rejected if the treasury PDA cannot cover the position's max payout. A drained pool means new bets fail until it is topped up. This is play-money devnet SOL.
- **Session key.** The live key is in secure storage on Android. Ending the session is how funds return to the main wallet. Keep the phone unlocked policy in mind: the store uses `WHEN_UNLOCKED_THIS_DEVICE_ONLY`.
- **Keeper.** The hosted relayer is a Vercel function; `/health` reports the settlement keeper as a **separate worker**, not that function. Settlement itself is permissionless, and the Byte API settles its own runs.
- **Oracle.** Settlement rejects a price published before expiry, and a wide confidence interval is rejected at open. A dead feed can delay settlement until the 300s refund path.
- **Seeker.** Built for Seeker (MWA, Seed Vault, tall-phone console). Not yet run on a physical Seeker. Screenshots are viewport captures.
- **Optional 3D.** A native `expo-gl` crash cannot always be caught by the JS fallback; production builds can leave `EXPO_PUBLIC_CONSOLE_3D` off.

### Team

A student team in **Accra, Ghana** (Accra Technical University), entering the Dev3pack Global Hackathon **Solana** track, the **Best Seeker Mobile App** (Solana Mobile) track, and the **Byte** track.

- [Royale Alaka](https://github.com/RicheySon) (`RicheySon`) — [@RoyaleAlaka](https://x.com/RoyaleAlaka) — backend, web, and blockchain
- [dcablorh](https://github.com/dcablorh) — repository and handheld / visual work

### License

Apache License 2.0 (see `app/LICENSE`).
