# SOLGO: call the next tick

SOLGO is a phone-first price game on Solana. You pick a call and stake PLAY credits:
- **▲ UP / ▼ DOWN**
- **RANGE** (price stays inside a band)
- **MOONSHOT** (leveraged long/short)
- **LUCKY** (a provably fair spin)

The bet settles on-chain against a live Pyth price a few seconds or minutes later.
Network fees are sponsored, and bets settle themselves.

> **Play money only.** SOLGO runs on **Solana devnet**. PLAY credits (1 PLAY = 0.001 devnet SOL, display only) have **no cash value** and can't be bought or cashed out. **18+.** This isn't gambling or financial advice.

| | |
|---|---|
| Program (devnet) | `FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E` |
| App | Expo / React Native, Solana Mobile Wallet Adapter (Seeker / Saga / any MWA wallet) |
| Oracle | Pyth `PriceUpdateV2` push feeds (SOL/USD, BTC/USD) |
| Backend | `services/relayer`: gasless relayer, settlement keeper, history index |

## Architecture

```
 app (Expo + MWA) ──wallet-signed tx──► relayer /v1/sponsor ──co-sign + submit──► solgo program (devnet)
        ▲                                   keeper ──settle_position / refund_expired──►     │
        └──────── /v1/history ◄──────── history index ◄──────── program events ◄─────────────┘
```

- **Program** (`app/anchor/programs/solgo`): positions, treasury PDA, Pyth-checked strike/band pricing caps, permissionless settlement, and refunds when the oracle is stale. See [docs/program.md](docs/program.md).
- **Relayer** (`services/relayer`): the wallet signs first, then the relayer validates the transaction (SOLGO-only instructions, compute caps, per-wallet rate limit), co-signs as fee payer and submits. Players need **0 SOL for fees**. See [docs/relayer.md](docs/relayer.md).
- **Keeper**: settles every expired position as soon as Pyth has a price published after expiry. It also liquidates Moonshots early, forfeits unrevealed Lucky spins, and refunds stale-oracle bets.
- **App** (`app/src/features/solgo`): `data-access/` holds hooks and pure logic, and `ui/` holds presentational components built from the design system in `solgo-design/`.

More detail: [docs/architecture.md](docs/architecture.md).

## Run it

**App**
```bash
cd app
pnpm install
cp .env.example .env            # set EXPO_PUBLIC_RELAYER_URL (or leave empty to pay fees directly)
pnpm android                    # dev build on a device/emulator with an MWA wallet (set it to devnet)
npx expo export --platform android   # bundle check
```

**Relayer + keeper**
```bash
cd services/relayer
pnpm install --ignore-workspace
cp .env.example .env            # FEE_PAYER_KEYPAIR points OUTSIDE the repo; fund it with devnet SOL
set -a; . ./.env; set +a
pnpm start                      # :8787 (GET /health, GET /v1/config, POST /v1/sponsor, GET /v1/history)
```

**Program**
```bash
cd app && pnpm anchor:build && npx -y tsx anchor/scripts/smoke.ts
```

**Local end-to-end** (validator, relayer, keeper, six bets, zero-fee check): see [docs/relayer.md](docs/relayer.md#local-end-to-end-test).

## Built for Ghana 🇬🇭

- **GH₵ display:** prices and P/L can be shown in cedis at a labelled, display-only fun rate.
- **Ghana leaderboard (planned):** "Harmattan Season" rankings built from the on-chain history index, alongside Global and Friends.
- **No SOL needed to start:** sponsored fees mean a new player only needs a wallet. That matters where buying crypto for gas is a real hurdle.
- **Low-data mode** in the design for patchy mobile data.

## Responsible play

The 18+ gate, play-money notice, a loss limit chosen at onboarding, cool-off nudges and a break lock are part of the product design. They aren't afterthoughts.

## License

MIT (see `app/LICENSE`).
