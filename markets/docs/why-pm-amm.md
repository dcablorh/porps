# Why Porps runs on pm-AMM

Porps lists short rolling markets: "will BTC be at or above the strike at 10:00 UTC?" Each one lives for 1 hour (or 15 minutes) and then settles to 1 or 0. That shape is hard for the usual market designs.

## The problem with short binary markets

- **Order books** need makers quoting both sides every minute of every window. With dozens of new markets an hour, most books would sit empty.
- **LMSR and constant-product AMMs** quote the same depth whether a market has two days or two minutes left. Near expiry the outcome is almost known, so a fixed-depth pool is a free option for anyone who sees the price, and LPs lose most of their deposit in the last minutes (loss-versus-rebalancing).

## What pm-AMM does differently

pm-AMM (Paradigm's "uniform AMM" for prediction markets, deployed on Solana by Predict) prices an outcome token as if the underlying score follows Gaussian noise, and it **shrinks liquidity as expiry approaches**: effective liquidity is `L_eff = L_0 · sqrt(T − t)`. In practice:

- Early in a round the pool is deep, so a 25 mUSDC trade barely moves the odds.
- In the last minutes the pool is thin, so late trades pay for the information they carry instead of draining LPs.
- LP loss is roughly uniform over time, which is what lets one keeper seed every round with a small, predictable deposit (100 mUSDC for 15 minute rounds, 200 mUSDC for 1 hour rounds).

Porps adds one more guard on top: trading halts 60 seconds before close, so nobody trades on a Pyth print they already see.

## How Porps uses it

| Step | What happens | Where |
| --- | --- | --- |
| Open | The keeper reads the Pyth print for the asset, writes the strike into the market name, calls `initializeMarket` at 50/50 and `depositLiquidity`, plus an SPL Memo audit record, in one transaction | `markets/keeper/src/keeper.ts` |
| Trade | Burner wallets swap mUSDC for UP (YES) or DOWN (NO) shares; the app quotes with the same math as the program (`quoteSwap`), including the 2% fee on the mUSDC leg | `markets/web/src/screens/Trade.tsx` |
| Settle | After close the keeper withdraws its liquidity, then calls `resolveMarket` with the first Pyth print at or after close (or the latest print after a 10 minute grace window, marked late) and a second memo record | `markets/keeper/src/keeper.ts` |
| Claim | Winners claim 1 mUSDC per winning share | app Positions screen |

The fee split was verified on chain: of the 2% fee, 1% goes to the pm-AMM DAO and 1% to the market creator, which is the Porps keeper. That creator fee is also how the Stats page counts every trade: each one leaves a mark in the keeper's mUSDC account.

## Trust model, plainly

pm-AMM resolution is authority-only. On Porps the authority is the keeper wallet, so you trust it to report the Pyth price honestly. To make that checkable, every open and every resolve carries a JSON memo with the Pyth feed account, feed ID, raw price, exponent, confidence and publish time, in the same transaction as the action. The receipt screen re-checks those fields against the asset config and the on-chain result. The `markets/resolver` Anchor program (in progress) moves the authority to a PDA that only accepts a verified Pyth `PriceUpdateV2`, removing the keeper from the trust path.
