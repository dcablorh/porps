# The solgo program

Program ID (devnet and localnet): **`FuFawPY31gitojQAQBFjcYhMyfXXfdXPfXuE1g7YuB9E`**
Source: `app/anchor/programs/solgo`. Client: `app/anchor/src/client/js` (regenerate with `pnpm anchor:build && pnpm codama:js` in `app/`).

## Accounts

| Account | Seeds | Notes |
|---|---|---|
| `Config` | `["config"]` | Admin, fee (bps), stake limits, pause flag, and up to 8 assets. Each asset has a Pyth feed id, an optional pinned price account and a max staleness. |
| Treasury | `["treasury"]` | System-owned PDA. It holds stakes and pays winnings, and must cover a position's max payout at open. |
| `Position` | `["position", user, nonce_le]` | One per bet. It is closed (rent goes back to the user) on settle or refund. The nonce is not stored, so callers recover it from the opening transaction. |

## Instructions

| Instruction | Who | What |
|---|---|---|
| `initialize`, `upsert_asset`, `update_config` | admin | Setup. |
| `open_position` | player | Mode 0 UpDown (strike within 2% of the live price, ≤ 1.90x) or mode 1 Range (multiplier capped by band width and duration, 95% RTP). |
| `open_moonshot` | player | Mode 3: long/short at leverage 2/5/10/25 with a capped payout. Liquidated at ≤ 10% of the stake. |
| `open_lucky` | player | Mode 2: commits `sha256(secret ‖ user ‖ nonce)`, then the position waits in `PENDING_REVEAL`. |
| `reveal_lucky` | anyone with the secret | Within 30 s. Picks the strike offset and multiplier from a 16-entry table using the secret plus a later slot hash. |
| `settle_position` | anyone (keeper) | After expiry, with a Pyth price published ≥ expiry. It also settles liquidated Moonshots early, forfeits unrevealed Lucky bets, and refunds if the oracle is stale past the grace window. |
| `refund_expired` | anyone | Refunds the stake when the oracle has been dead for 300 s past expiry. |

Events: `PositionOpened`, `LuckyRevealed`, `PositionSettled`, `PositionRefunded`.

## Settlement rules

- Price source: a Pyth `PriceUpdateV2` account with full verification. It can be the sponsored push feed (SOL/USD `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`) or a pinned account per asset.
- Settlement only accepts a price published at or after expiry, so nobody can settle against a stale pre-expiry price.
- A confidence interval above 10% of the price is rejected at open.
- The fee is taken from winnings (Moonshot: from profit). The payout never drains the treasury below rent-exempt.

## Build, test, deploy

```bash
cd app
pnpm anchor:build                                  # program + IDL
npx -y tsx anchor/scripts/smoke.ts                 # e2e against RPC_URL (see header for env)
# devnet deploy (needs ~4 devnet SOL on the deployer):
solana program deploy anchor/target/deploy/solgo.so --program-id <program-keypair.json> --url devnet
```
Keypairs are never committed. Keep them outside the repo.
