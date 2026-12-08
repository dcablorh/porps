# Porps: phone-first up/down prediction rounds for crypto users in Ghana

**Value in one line:** Porps lets anyone in **Accra, Ghana** make a small, short call on a crypto price ("will SOL be higher in 15 minutes?") from a phone browser, in under a minute, with **no install, no exchange account and no leverage**. The most you can lose is the stake you choose, the odds come from a shared on-chain pool (Spark's **pm-AMM**), and the result is settled by **Pyth**, so anyone can check it.

Every 5, 15 and 60 minutes a new round opens on SOL, BTC or ETH at the live Pyth price. You call **UP** (it ends at or above that strike) or **DOWN**, stake devnet USDC or SOL, and see your payout before you confirm. Open the site and a burner wallet with a one-time 200 USDC grant is ready, or connect Phantom, Solflare or any Solana wallet.

| At a glance | |
| --- | --- |
| **Program IDs (devnet)** | pm-AMM: [`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`](https://explorer.solana.com/address/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet) · Porps `porps_resolver`: [`7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s`](https://explorer.solana.com/address/7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s?cluster=devnet) · all addresses: [On-chain programs and addresses](#on-chain-programs-and-addresses-devnet) |
| **Live app** | **https://porps-markets.vercel.app** (Solana devnet) |
| **Demo video** | _YouTube link: added before submission_ |
| **Code** | this repo, branch `feat/markets`, folder [`markets/`](markets) |
| **Team** | Accra, Ghana: DC ([@dcablorh](https://github.com/dcablorh)), Royale Alaka (Godrich Armah, [@RicheySon](https://github.com/RicheySon)) and Richmond Andoh ([@Richy_dev1](https://x.com/Richy_dev1)) |
| **Built on** | pm-AMM (Spark / $PREDICT) · Pyth push oracles · Solana devnet · Wallet Standard + Mobile Wallet Adapter |

> Devnet only. Devnet USDC and devnet SOL have no cash value. Not financial advice.

<p align="center">
  <img src="docs/screenshots/markets/mobile-trade.png" alt="Porps trade screen on a phone: BTC 15m round, strike, live Pyth price, stake 10 USDC, pays 14.99 USDC if UP" width="250">
  <img src="docs/screenshots/markets/desktop-markets.png" alt="Porps on desktop: live SOL, BTC, ETH rounds, up next and just resolved" width="520">
</p>

## Contents

[The problem in Ghana](#the-problem-and-the-local-need-accra-ghana) · [Try it in 60 seconds](#try-it-in-60-seconds-for-judges) · [How a round works](#how-a-round-works) · [Why pm-AMM](#why-pm-amm-and-not-an-order-book-lmsr-or-parimutuel) · [Architecture](#architecture) · [On-chain addresses](#on-chain-programs-and-addresses-devnet) · [Pyth and RPC](#oracle-and-rpc) · [Traction](#traction-read-from-chain) · [Built during the hackathon](#what-we-built-during-the-hackathon-dec-18-vs-what-already-existed) · [Trust model](#trust-model) · [Run it](#run-it) · [Roadmap](#roadmap) · [Team](#team)

## The problem and the local need (Accra, Ghana)

We are a student team at Accra Technical University in **Accra, Ghana**. Around us, crypto is something people watch on their phones every day. Ghana's Parliament passed the Virtual Asset Service Providers Act in December 2025 (Act 1154, now supervised by the Bank of Ghana and the SEC), and figures presented at the time put crypto ownership at an estimated 10–15% of Ghanaian adults, with only about 58% of adults banked ([GNA, Dec 2025](https://gna.org.gh/2025/12/ghana-is-ready-for-cryptocurrency-adoption-awaits-presidential-assent/), [Bank of Ghana](https://www.bog.gov.gh/virtual-assets/)).

Most people we know who want to act on a short view ("will SOL be higher in an hour?") have three options, and all of them are bad:

1. **Perpetual futures.** These need an exchange account, margin and leverage. A small call can be liquidated, and the screens are built for professional traders, not for a phone on a mobile data plan.
2. **"Up/down" betting apps.** The house sets the odds, keeps the spread and settles off-chain, so there is no way to check the result.
3. **Long-dated prediction markets.** They are thin on short windows and order books sit empty for a 15-minute question.

Porps is built for that Accra user. It's **one phone screen**, a **fixed, known maximum loss** (your stake), a **round that is always on**, odds from a **shared on-chain pool**, and a result **you can check against Pyth**. It runs in any mobile browser with no install. A burner wallet removes the "first get a funded Solana wallet" wall, and people who already use Phantom or Solflare can connect them. Stakes start at 5 USDC or 0.05 SOL.

**A user story (the person we design for).** Kofi is a 22-year-old student at Accra Technical University. He follows SOL on his phone and has a view on the next 15 minutes, but he has never opened a futures exchange. He opens **https://porps-markets.vercel.app** in Chrome on his Android phone. A burner wallet appears, already holding the 200 USDC one-time grant (devnet). He picks the **SOL 15m** round, presses **UP**, turns the stake dial to **10 USDC**, and sees the quote: about 0.50 per share, pays about 19 USDC if UP, fee 2% (0.20 USDC). He presses **TRADE**. Fifteen minutes later, **Positions** shows WON or LOST, and if he won he presses **CLAIM**. He can open the round's **receipt** and compare the settle price with Pyth himself. His worst case was known from the start: 10 USDC. If he already uses Phantom or Solflare, he connects it instead, and Porps reconnects it the next time he opens the site.

Kofi is a persona, not a recorded user. Today the app is on devnet with test tokens that have no cash value.

Ghana's new VASP licensing regime is also why Porps is on devnet today. We want the product, the oracle path and the user experience proven in public before any real-money launch, which would be licensed (see [Roadmap](#roadmap)). The app is not geofenced. Anyone anywhere can use it, and we do not claim a Ghanaian user base yet.

## Try it in 60 seconds (for judges)

1. Open **https://porps-markets.vercel.app** on a phone or a desktop browser. No install, no sign-up.
2. A **burner wallet** is created in your browser. It gets a **one-time 200 devnet USDC grant**, enforced on chain once per wallet, and a small devnet SOL drip for fees. Or open **MENU → wallet** and connect **Phantom, Solflare** or any Wallet Standard wallet set to devnet. Porps remembers the wallet you chose and reconnects it when you come back.
3. On **Markets**, pick a live round (SOL 5m, or SOL/BTC/ETH 15m or 1h). Use the **USDC / SOL** switch at the top to choose what you stake.
4. Press **UP** or **DOWN**, set the stake with the dial or the 5 / 10 / 25 / 50 chips (tap the readout for a custom amount), read the quote (price per share, payout if you win, 2% fee), and press **TRADE**.
5. When the round closes, **Positions** shows WON or LOST. Press **CLAIM** to collect. **Resolved** lists every settled round with its strike, its settle price and a Pyth receipt.

If the rounds list looks empty for a moment: 5m and 15m rounds are opened **on demand**. Your visit signals the keeper and a new round appears within about a minute. 1h rounds are always open.

<p align="center">
  <img src="docs/screenshots/markets/desktop-positions-claim.png" alt="Positions on desktop after four SOL 5m rounds: one won, CLAIM 8.43 USDC" width="520">
  <img src="docs/screenshots/markets/mobile-resolved.png" alt="Resolved rounds on a phone" width="250">
</p>

## How a round works

1. **Open.** A keeper reads the Pyth `PriceUpdateV2` push account for the asset and refuses a print older than 3 minutes. It then calls pm-AMM `initializeMarket` at 50/50 with that price as the strike, and `depositLiquidity` from the **house vault**. The market name carries the strike and window, for example `BTC ≥ $47437.64 · Dec 07 21:41 UTC · 15m`. Market ids are derived from the window and the token, so two keepers can never open the same round twice. An SPL Memo audit record (feed, price, exponent, confidence, publish time) rides in the same transaction.
2. **Trade.** Players swap USDC or wSOL for UP (YES) or DOWN (NO) outcome tokens on that market's pm-AMM pool. A winning share pays 1.00. The app quotes with the same curve math as the program (`quoteSwap`, including the 2% fee and price impact) before you sign. Trading halts 60 seconds before close so nobody trades on a price they can already see.
3. **Settle.** After close, the keeper withdraws the house liquidity and resolves the market with the first Pyth print published at or after the end time. **UP wins if the settle price is at or above the strike.** A second memo records the settle print. If no print arrives within the grace window, the latest print is used and the record is marked late.
4. **Claim.** Winners redeem winning shares for 1.00 USDC or SOL each, from **Positions**.

| Round | Assets | Staked in | House liquidity per round |
| --- | --- | --- | --- |
| 5 minutes | SOL | USDC | 15 USDC |
| 15 minutes | SOL, BTC, ETH | USDC or SOL | 25 USDC / 0.02 SOL |
| 1 hour | SOL, BTC, ETH | USDC or SOL | 40 USDC / 0.04 SOL |

**Economics.** The builder wallet is the **house vault**. It seeds every pool, winners are paid on chain from the market vault, and the remaining liquidity, including what losing stakes leave in the pool, returns to the house when the keeper withdraws. The pm-AMM charges **2% per trade**. On chain, 1% goes to the market creator (Porps) and 1% to the pm-AMM DAO. That creator fee is Porps' revenue line.

## Why pm-AMM (and not an order book, LMSR or parimutuel)

Porps lists short binary markets that live 5 to 60 minutes and then settle to 1 or 0. Dozens open every hour. That shape breaks most market designs:

- An **order book** needs makers quoting both sides of every new 15-minute market. Most books would be empty.
- **LMSR and constant-product AMMs** quote the same depth with two minutes left as with two days left. Near expiry the outcome is almost known, so a fixed-depth pool is a free option, and LPs lose most of the deposit in the final minutes.
- **Parimutuel** pools give no price until the pool closes. You cannot see your payout when you commit, and you cannot exit early.

**pm-AMM** (Paradigm's "uniform AMM" for prediction markets, deployed on Solana by Spark / $PREDICT) prices outcome tokens assuming Gaussian score dynamics and **shrinks liquidity as expiry approaches** (`L_eff = L₀·√(T−t)`). Early in a round the pool is deep, so a 10 USDC call barely moves the odds. In the last minutes the pool is thin, so late trades pay for the information they carry. LP loss is roughly uniform over time, which is why **one house vault can seed every round with a small, predictable deposit** (15–40 USDC) and still quote live odds from the first second. That is what makes an always-on, short-round market practical for us. Porps adds a 60-second pre-close halt on top.

pm-AMM is the core of Porps, not a side feature. Every round is a pm-AMM market, and every quote, trade, payout and fee goes through the pm-AMM program `GV1FMGHR…N16y`. Instructions used: `initializeMarket`, `depositLiquidity`, `swap`, `withdrawLiquidity`, `resolveMarket`, `claimWinnings` / redeem. Longer write-up: [`markets/docs/why-pm-amm.md`](markets/docs/why-pm-amm.md).

## Architecture

```
            Phone / desktop browser (orange handheld console UI, React + Vite)
            burner wallet  |  Phantom / Solflare / Wallet Standard / MWA
                 | swap, claim (signed in the browser)
                 v
  +---------------------------+        +----------------------------------+
  |  pm-AMM program (devnet)  |<-------|  Keeper (box process + Vercel     |
  |  GV1FMGHR…N16y            | create |  /api/keeper, same code)          |
  |  one market per round     | deposit|  - reads Pyth PriceUpdateV2       |
  +---------------------------+ resolve|  - opens 5m/15m on demand, 1h     |
                 ^               withdraw|  - withdraws LP, resolves, memos  |
                 |                       +----------------------------------+
   Pyth push feeds (SOL, BTC, ETH)              ^
                                                | "porps-presence v1" memo
  Vercel functions (markets/web/api):           |
   /api/grant    one-time 200 USDC per wallet (on-chain marker account)
   /api/gas      capped devnet SOL drip for fees
   /api/presence visit heartbeat: short rounds open only when someone is on the site
   /api/rpc      same-origin RPC proxy (mobile Safari)
   /api/keeper   serverless keeper tick
```

| Folder | What it is |
| --- | --- |
| [`markets/web`](markets/web) | The app (React, Vite, `@solana/wallet-adapter`, Wallet Standard, MWA) and its Vercel API functions. The console UI is in `src/console/`. |
| [`markets/keeper`](markets/keeper) | Opens, funds, withdraws and resolves rounds. Uses the pm-AMM SDK client, Pyth push feeds and SPL Memo audit records. Has a watchdog. |
| [`markets/resolver`](markets/resolver) | `porps_resolver`, our Anchor program. It makes a PDA the pm-AMM market authority, so resolve becomes permissionless and Pyth-verified on chain. See the [trust model](#trust-model). |
| [`markets/docs`](markets/docs) | Why pm-AMM. |

## On-chain programs and addresses (devnet)

Public addresses only.

| What | Address |
| --- | --- |
| pm-AMM program (Spark / $PREDICT) | [`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`](https://explorer.solana.com/address/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet) |
| `porps_resolver` (our Anchor program) | [`7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s`](https://explorer.solana.com/address/7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s?cluster=devnet) |
| Resolver authority PDA | [`BY3pVhcGGKR1euNj9xP1K6guqMdpCgYtckxqQKwR2gym`](https://explorer.solana.com/address/BY3pVhcGGKR1euNj9xP1K6guqMdpCgYtckxqQKwR2gym?cluster=devnet) |
| House vault / keeper / market creator | [`AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre`](https://explorer.solana.com/address/AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre?cluster=devnet) |
| Grant wallet (200 USDC per new wallet) | [`4wKZRwK99NZg9dvVnnVss5S4h6YmyLc3jQDjVELF4B7A`](https://explorer.solana.com/address/4wKZRwK99NZg9dvVnnVss5S4h6YmyLc3jQDjVELF4B7A?cluster=devnet) |
| Sponsor (gas drip, presence memos) | [`7eEYMWmesxi2XAoNLUcTgkN1sesS1Yw76Gi9GBDBDXKP`](https://explorer.solana.com/address/7eEYMWmesxi2XAoNLUcTgkN1sesS1Yw76Gi9GBDBDXKP?cluster=devnet) |
| pm-AMM DAO fee account owner | [`4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph`](https://explorer.solana.com/address/4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph?cluster=devnet) |
| Collateral: Circle devnet USDC | [`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`](https://explorer.solana.com/address/4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU?cluster=devnet) |
| Collateral: wrapped SOL | `So11111111111111111111111111111111111111112` |
| Pyth SOL/USD push feed | [`7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`](https://explorer.solana.com/address/7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE?cluster=devnet) |
| Pyth BTC/USD push feed | [`4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo`](https://explorer.solana.com/address/4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo?cluster=devnet) |
| Pyth ETH/USD push feed | [`42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC`](https://explorer.solana.com/address/42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC?cluster=devnet) |
| Retired: mock USDC used by the first rounds (5–7 Dec) | [`3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`](https://explorer.solana.com/address/3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ?cluster=devnet) |

## Oracle and RPC

- **Pyth.** Strikes and settlement prices come from Pyth's sponsored **push feeds** (`PriceUpdateV2` accounts, shard 0) on devnet, read on chain by the keeper and by `porps_resolver`. We list only assets whose devnet feed we measured as fresh (SOL ~30 s, BTC ~20 s, ETH ~100 s between updates on 5 Dec). BONK, WIF, JTO and JUP were stale and are left out. Optional Hermes fallback: `PYTH_HERMES_URL` + `PYTH_API_KEY`. The price line on the chart is a Coinbase 1-minute reference for display only. **Pyth alone decides every round.**
- **RPC.** The live deployment uses the public Solana devnet RPC (`https://api.devnet.solana.com`). The browser reaches it through a same-origin edge proxy at `/api/rpc`, which mobile Safari and some carriers need. Every component reads `RPC_URL` / `VITE_RPC_URL`, so pointing Porps at a dedicated provider is a one-line config change.

## Traction (read from chain)

Every Porps trade pays the pm-AMM fee: 1% to the market creator (the Porps house vault or the resolver PDA) and 1% to the pm-AMM DAO. So the creator's token accounts list every trade, and we count from there: we parse each transaction for the trader, the amount and the fee, and leave out the keeper's own transactions. Counted from devnet on **8 Dec 2026, 14:05 GMT**, from the first market on 5 Dec:

| Collateral | Trades | Distinct wallets | Volume | Fees (2%) |
| --- | --- | --- | --- | --- |
| Devnet USDC (since 7 Dec) | 15 | 5 | 119 USDC | 2.38 USDC |
| Devnet SOL (since 7 Dec) | 2 | 1 | 0.05 SOL | 0.001 SOL |
| Mock USDC (5–7 Dec, retired) | 10 | 7 | 154 mUSDC | 3.08 mUSDC |

On the supply side, the keeper has opened **more than 330 pm-AMM markets** on devnet since 5 Dec (SOL, BTC and ETH, every horizon, both tokens), and settles each one from Pyth after it closes.

Plainly: these numbers are early and mostly the team, friends and our test wallets. We are not claiming an organic user base. The counting script is the same logic as [`markets/web/api/stats.ts`](markets/web/api/stats.ts), and anyone can re-run it against the house vault [`AoZNpDaj…TWre`](https://explorer.solana.com/address/AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre?cluster=devnet).

## What we built during the hackathon (Dec 1–8) vs what already existed

**What existed before 1 December.** Our team built a single-player handheld "call the next tick" console called **SOLGO** for the Dev3pack Global Hackathon (submitted 29 Nov 2026; 2nd in Ghana and 1st in the Solana Mobile track). It has an Expo Android app (`app/`), a house-treasury Anchor program (`FuFawPY3…`), a relayer and a Byte game API (`services/`). It bet against a fixed house treasury at a fixed 1.90× payout, on SOL only. **None of it is pm-AMM, and none of it is part of this entry's markets code.** What carried over is the **orange handheld look** and the team's Pyth experience. Details: [docs/earlier-console.md](docs/earlier-console.md).

**What is new in this hackathon: everything under [`markets/`](markets).** The first commit on that path is `59ae762` on 5 Dec 2026. Dec 1–4 commits in this repo are console-site and device-art polish on the earlier build.

| Date | What landed (commit) |
| --- | --- |
| 5 Dec | Rolling keeper on pm-AMM with Pyth strikes and memo audit records (`59ae762`). The web app: burner wallets, live pm-AMM odds, UP/DOWN trades, positions, claims, receipts, pre-close halt (`8bbaeb2`). Multi-asset SOL/BTC/ETH on verified fresh Pyth feeds (`c136a4b`). Serverless keeper with deterministic market ids (`346b2b1`). **`porps_resolver` Anchor program** with a PDA authority and permissionless Pyth-verified resolve, deployed to devnet (`8e01327`, `78c5ef5`, `8f7a48d`, `83b2de1`). Capped gas drip (`609c979`). On-chain traction stats (`fa740cd`, `e976916`). |
| 6 Dec | Design system and screen inventory for the handheld (`7139c3c` and others, mostly on the Android app). |
| 7 Dec | Wallet Standard connect (Phantom, Solflare, any standard wallet), MWA on Android, mobile deep links (`ff84215`). Same-origin RPC proxy so mobile Safari can trade (`176ce35`, `77b40aa`). **Real devnet USDC and SOL as collateral, mock USDC retired, house vault** (`cc9dbdb`). One-time 200 USDC grant enforced on chain (`/api/grant`). 5m/15m/1h rounds and **on-demand short rounds through a presence heartbeat** (`607ebe9`). **Console redesign of the trading screens** (Markets, Trade, Positions, Resolved, MENU) on mobile and desktop (`39a3094`, `8f1c759`). |
| 8 Dec | Keeper watchdog (`b9c35cd`). The chosen wallet persists and reconnects silently (`f8bf38e`). |

Open-source components we build on, not ours: the pm-AMM program and `@pm-amm/sdk` (Spark / $PREDICT), Pyth, Solana wallet-adapter, Anchor.

## Trust model

pm-AMM resolution is authority-only: the market's authority reports the outcome. On Porps:

- **Current rounds (USDC and SOL collateral).** The keeper wallet `AoZNpDaj…TWre` is the market authority. Every open and every resolve carries an SPL Memo in the same transaction with the Pyth feed account, feed id, raw price, exponent, confidence and publish time. The receipt screen re-reads those records and checks the feed, the signer, the publish window (or flags it late) and the at-or-above rule against the on-chain outcome. Anyone can compare the recorded price with Pyth's public history.
- **`porps_resolver` (live on devnet, used for the SOL and BTC mock-USDC rounds on 5–7 Dec, 41 markets).** The market authority is the resolver PDA `BY3pVhc…R2gym`, so the keeper cannot pick the outcome. `resolve` is **permissionless** and accepts only a fully verified Pyth `PriceUpdateV2` for the market's feed, inside the settle window and within a confidence cap. It writes an Audit PDA that the receipt re-reads. The resolver config currently holds one collateral mint (the retired mock USDC). Re-pointing it at the USDC and wSOL rounds is the first roadmap item.

## Repository map

**This entry (new, 5–8 Dec) is everything under [`markets/`](markets).** The other top-level folders are the earlier handheld console (Dev3pack, November), kept for reference.

```
porps/
├── markets/                         ← Porps Markets (this hackathon)
│   ├── web/                         React + Vite app and Vercel functions (Vercel root: markets/web)
│   │   ├── src/console/             orange handheld-console UI (Markets, Trade, Positions, Resolved)
│   │   ├── src/screens/             landing and fallback screens
│   │   ├── src/lib/                 pm-AMM quotes, Pyth, wallets, burner, collateral, history
│   │   ├── api/                     grant, gas drip, presence heartbeat, keeper tick, RPC proxy, stats
│   │   └── vercel.json              same-origin /api/rpc edge proxy
│   ├── keeper/                      round keeper: open, fund, withdraw, resolve (src/), watchdog
│   ├── resolver/                    porps_resolver Anchor program (programs/), TS client, tests
│   └── docs/why-pm-amm.md           why pm-AMM fits short binary rounds
├── docs/                            earlier-console.md, architecture, program, relayer, design, screenshots
├── app/                             earlier Android console (Expo / React Native, Mobile Wallet Adapter)
├── services/relayer/                earlier console relayer and Byte game API
├── artifacts/, images/              design artboards and images
└── LICENSE                          Apache-2.0
```

## Run it

**Prerequisites:** Node.js 20+ and npm. For the resolver: Rust, the Solana CLI 4.3+ and Anchor. Fund test keypairs from <https://faucet.solana.com> (devnet SOL) and <https://faucet.circle.com> (devnet USDC).

```bash
# web app (Vite + React) and its Vercel API functions
cd markets/web && npm install && npm run dev         # http://localhost:5173 (/api/* runs on Vercel)
npm run typecheck

# keeper: opens, funds, withdraws and resolves rounds on devnet
cd markets/keeper && npm install && npm run typecheck
solana-keygen new -o /path/outside/repo/builder.json  # fund it with devnet SOL and devnet USDC
BUILDER_KEYPAIR=/path/outside/repo/builder.json npx tsx src/index.ts          # loop every 15 s
BUILDER_KEYPAIR=/path/outside/repo/builder.json npx tsx src/index.ts --once   # one tick
HORIZONS=15m,1h ASSETS=SOL,BTC npx tsx src/index.ts                            # subset

# porps_resolver (Anchor, SBPFv3; devnet Agave 4.x rejects SBPFv0)
cd markets/resolver && npm install && npm run build:test && npm test && npm run typecheck
# needs Solana CLI 4.3+; cargo build-sbf --arch v3 --tools-version v1.57
npm run build && npm run deploy:devnet
```

The keeper runs in two places that share one codebase (`markets/web/scripts/sync-keeper.sh` copies it): a long-lived process with a watchdog, and the `/api/keeper` function that the app pings while someone has Porps open. Deterministic market ids stop them from opening duplicates.

Secrets are never committed. The Vercel project's environment variables are set as **sensitive**: `PORPS_BUILDER_KEY` (house vault/keeper), `PORPS_DRIP_KEY` (grant wallet), `PORPS_SPONSOR_KEY` (gas drip and presence). Tunables include `RPC_URL`, `ASSETS`, `HORIZONS`, `GRANT_USDC`, `GRANT_MAX_PER_IP`, `GRANT_MAX_PER_DAY`, `PRESENCE_WINDOW_SECS` and `PYTH_HERMES_URL`. Templates: [`markets/web/.env.example`](markets/web/.env.example), [`markets/keeper/.env.example`](markets/keeper/.env.example), [`markets/resolver/.env.example`](markets/resolver/.env.example).

## Limits we know about

- **Devnet only.** Devnet USDC and SOL have no value. The pm-AMM program has the same id on mainnet, so the keeper refuses any mainnet RPC.
- **Market rent.** Each pm-AMM market costs about 0.028 SOL in rent, and pm-AMM requires at least 5 minutes per market. That is why 5m and 15m rounds open on demand and 1h rounds always run.
- **Authority.** Current USDC/SOL rounds use the keeper as pm-AMM authority, with memo audits (see [Trust model](#trust-model)).

## Roadmap

1. **Trustless settlement for every round.** Point `porps_resolver` at the USDC and wSOL collateral so all rounds use a PDA authority and permissionless, Pyth-verified resolve.
2. **Portfolio view.** P&L, win rate and history across all rounds for a wallet, rebuilt from chain on any device.
3. **Dedicated RPC and a hosted keeper schedule,** so rounds keep opening on a fixed cadence without a visit.
4. **More assets** as Pyth devnet/mainnet feeds allow (BNB and XRP are already in the resolver's feed list), and longer rounds (4h, daily).
5. **Social calls.** Share a round link that opens straight into the trade screen, a weekly leaderboard, and streaks.
6. **Mainnet with real USDC,** after an audit of `porps_resolver`, and in Ghana only through a licensed partner under the VASP Act. Mobile-money on-ramps would come through that partner.

## Team

A student team from **Accra, Ghana** (Accra Technical University). Our previous Solana project, SOLGO, placed 2nd in Ghana at the Dev3pack Global Hackathon and won its Solana Mobile track.

- **Royale Alaka** (Godrich Armah), [@RicheySon](https://github.com/RicheySon), [@RoyaleAlaka](https://x.com/RoyaleAlaka): keeper, pm-AMM and Pyth integration, `porps_resolver`, web app and API.
- **[@dcablorh](https://github.com/dcablorh)**: repository owner, handheld console design and visual work.
- **Richmond Andoh**, [@Richy_dev1](https://x.com/Richy_dev1): teammate.

## License

Apache License 2.0 (see [`LICENSE`](LICENSE); the same file is also at `app/LICENSE`). pm-AMM, Pyth and the Solana libraries keep their own licenses.

## The earlier console (pre-hackathon)

The Android console, its Anchor treasury program and the Byte API are documented in [docs/earlier-console.md](docs/earlier-console.md). They are **not** part of this entry.
