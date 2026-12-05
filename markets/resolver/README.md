# Porps resolver (`porps_resolver`)

Trust-minimised settlement for Porps / SOLGO Markets: rolling "SOL above strike" UP/DOWN markets on
[pm-AMM](https://predict-pm-amm.dev) (devnet), settled from Pyth SOL/USD with no human in the loop.

**Devnet only.** Program id: `7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s`.

## Why an on-chain resolver (path 2a)

From the pm-AMM IDL (`@pm-amm/sdk` 0.2.0, `src/idl/pm_amm.json`):

- `initialize_market.accounts.authority` is `{ writable: true, signer: true }`, a plain Signer, no address or
  `has_one` constraint. It is also the rent payer. A PDA can therefore be the authority by signing via `invoke_signed`
  (it just has to be a system-owned, data-less account with lamports, which ours is).
- The authority is stored in `Market.authority` at creation. There is **no** set/transfer-authority
  instruction in the IDL, so it is fixed for the market's life. That is why our program creates the market itself.
- `resolve_market(winning_side: Side)` with accounts `signer {signer}` + `market {writable}`. It takes an
  **outcome** (`Side::Yes | Side::No`), not a price. pm-AMM checks `signer == market.authority` (`6008 Unauthorized`)
  and expiry (`6003 MarketNotExpired`). After resolution `Market.winning_side` is `1` = YES, `2` = NO.
- Duration: `6012 InvalidDuration`; empirically `end_ts - now == 300` is rejected, so we require `> 300 s`.

So the PDA is the only key that can resolve, and the program only resolves from a Pyth price that passes its checks.
Even the admin can't pick the outcome (tested: a direct `resolve_market` by the admin fails `Unauthorized`).

## Instructions

| ix | who | what |
|---|---|---|
| `initialize(params)` | admin, once | config PDA `["config"]`; authority PDA `["authority"]` |
| `create_market(market_id, end_ts, horizon_secs, name, initial_price_bps, authority_topup_to)` | admin | reads a fresh Pyth print (≤ `max_open_age_secs` old) as **strike**, tops up the authority PDA, CPIs `initialize_market` with the PDA as authority, creates the PDA's mUSDC fee ATA, writes `PorpsMarket` `["pmkt", pm_market]` |
| `resolve()` | **anyone** | at/after `end_ts`; Pyth checks (below); CPIs `resolve_market`; writes `Audit` `["audit", pm_market]` |
| `sweep_fees(amount)` | admin | moves creator-fee mUSDC (50% of the 2% swap fee) out of the PDA's ATA |
| `withdraw_sol(amount)` | admin | returns spare SOL from the authority PDA |
| `update_config(params, new_admin?)` | admin | tune limits |

### Pyth checks (`load_price` + resolve)
- account owner == Pyth receiver `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`, `PriceUpdateV2` discriminator
  (deserialised with `pyth-solana-receiver-sdk` 2.0.0)
- `verification_level == Full`
- `feed_id == ef0d8b6f…b56d` (SOL/USD)
- `price > 0`, `conf / price ≤ max_conf_bps` (default 50 bps)
- `end_ts ≤ publish_time ≤ end_ts + max_settle_delay_secs` (default 120 s)
- UP (YES) wins if `settle ≥ strike` (exponents normalised), else DOWN (NO)

`Audit` stores: pm_market, market_id, strike + expo, price, conf, expo, publish_time, feed_id, price_update account,
outcome, resolver, resolved_slot, resolved_ts.

## Keeper integration (`client/`)

```ts
import { createMarket, resolveMarket, fetchAudit } from '../resolver/client'
// admin = keypair that ran initialize (config.admin)
const { pmMarket, endTs, signature } = await createMarket(conn, admin, { horizonSecs: 900, endTs, liquidityUsdc: 100 })
// after endTs, any funded keypair:
const { signature, priceSource, audit } = await resolveMarket(conn, wallet, pmMarket)
```

`resolveMarket` uses the sponsored push feed `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` when its print is in
the settle window. It throws `WaitForPrint` while the feed hasn't printed past `end_ts` yet (retry on the next tick). If
the window was missed, it fetches the Hermes update **at `end_ts`** (`getPriceUpdatesAtTimestamp`), posts it fully
verified via `@pythnetwork/pyth-solana-receiver`, and resolves against it, so a market can never get stuck. **Note:** public `hermes.pyth.network` now returns 401 without an API key, so set
`PYTH_HERMES_URL` to a keyed Hermes endpoint for this fallback; without it, resolve within ~2 min of expiry (the push feed prints about every 40 s).
Low-level builders (`createMarketIx`, `resolveIx`, `pmDepositLiquidityIx`, decoders, PDAs) are in `client/layout.ts`.

Notes for the keeper: the LP position belongs to whoever deposits (not the PDA), so liquidity recovery
(`withdraw_liquidity`, `claim_lp_residuals`) still works from the keeper wallet. Swaps need the creator-fee ATA
`ATA(authority PDA, mUSDC)`, which `create_market` creates.

## Dev

```bash
npm i
npm run fixtures      # dumps pm_amm.so, mpl_token_metadata.so, mUSDC mint from devnet (gitignored)
npm run build         # cargo build-sbf (set RUSTUP_TOOLCHAIN if no rustup default)
npm test              # LiteSVM: real pm-AMM + Metaplex binaries
npm run deploy:devnet # keys default to ~/.config/solana/porps-devnet.json and porps-resolver-program.json
npm run e2e:devnet    # create ~330 s market, wait, resolve, write e2e-runs/<ts>.json
```

Keys are never stored in this folder; `.gitignore` blocks keypairs, `.env*` and `target/`.
