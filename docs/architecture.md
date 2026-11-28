# SOLGO architecture

SOLGO is a phone-first price game on Solana. You call where SOL (or BTC) goes in the next
tick (seconds to minutes), stake PLAY credits, and the bet settles on-chain against a
Pyth price. It runs on **Solana devnet with play money only**.

```
┌──────────────────────────┐   MWA (sign)    ┌──────────────────────┐
│  Expo / React Native app │ ─────────────►  │  Wallet (Seed Vault, │
│  app/src/features/solgo  │ ◄─────────────  │  Phantom, Solflare…) │
└──────┬─────────┬─────────┘                 └──────────────────────┘
       │ wallet- │ GET /v1/history
       │ signed  │ (settled bets)
       │ tx      ▼
┌──────▼──────────────────────────┐  co-sign as fee payer,   ┌──────────────────────┐
│ services/relayer                │  simulate, submit        │ Solana devnet        │
│  • /v1/sponsor  gasless relayer │ ───────────────────────► │  solgo program       │
│  • keeper       auto-settlement │  settle_position /       │  FuFawPY31gito…YuB9E │
│  • history      event indexer   │  refund_expired          │  Pyth PriceUpdateV2  │
└─────────────────────────────────┘ ◄─────────────────────── │  push feeds          │
                                     program logs (events)   └──────────────────────┘
```

## Components

| Part | Path | What it does |
|---|---|---|
| Program | `app/anchor/programs/solgo` | Anchor program: config, assets (Pyth feeds), positions, treasury PDA, permissionless settlement. See [program.md](program.md). |
| Client | `app/anchor/src/client/js` | Codama-generated TypeScript client, shared by the app, the relayer and scripts. |
| App | `app/src/features/solgo` | Expo app. `data-access/` holds hooks and pure logic; `ui/` holds presentational components that follow `solgo-design/component-spec.md`. |
| Relayer + keeper | `services/relayer` | Node/TypeScript (Hono). Sponsors network fees, settles expired bets, and indexes history. See [relayer.md](relayer.md). |

## Bet lifecycle

1. **Open.** The app reads the on-chain Pyth push feed, builds the strike or band, and sends
   `open_position`, `open_moonshot` or `open_lucky`. The stake moves into the treasury PDA,
   and the player pays rent for the Position account (it comes back on settle).
   - With the relayer, the relayer is the fee payer and the player pays **0 SOL in fees**.
   - Without it, the wallet pays the fee as usual.
2. **Lucky only:** the app calls `reveal_lucky` with its secret within 30 s. The spin uses
   that secret together with a slot hash produced after the commit.
3. **Settle.** After expiry, the keeper sees the open Position. Once the asset's Pyth account
   holds a price published at or after expiry, the keeper calls `settle_position`. The
   program pays out from the treasury and closes the Position, so rent goes back to the player.
   - A Moonshot can be settled early if it is liquidated.
   - A Lucky bet that was never revealed is forfeited once the reveal window closes.
   - If the oracle is stale past the 300 s grace window, `refund_expired` returns the stake.
4. **History.** Closed positions only live on as program events, so the relayer indexes
   `PositionOpened`, `LuckyRevealed`, `PositionSettled` and `PositionRefunded` and serves
   them at `/v1/history`.

## Units

- On-chain amounts are lamports.
- The app shows **PLAY credits**: 1 PLAY = 0.001 devnet SOL. This is display only, and PLAY has no cash value.
- Prices are raw Pyth integers (exponent −8 for SOL/USD and BTC/USD).

## Ghana angle

- A GH₵ display for prices and P/L. It's display-only and uses a labelled fun rate.
- A Ghana season leaderboard ("Harmattan Season") built from the history index. This is planned.
- Low-data mode and sponsored fees so a new player only needs a wallet.

## Responsible play

The 18+ gate, play-money notice, loss limit and cool-off are part of the design
(`solgo-design/`). Every screen footer says **PLAY credits · no cash value · 18+**.
