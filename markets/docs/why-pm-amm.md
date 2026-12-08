# Why Porps runs on pm-AMM

Porps lists short rolling binary markets: "will BTC be at or above $47,437.64 at 21:41 UTC?" Each round lasts 5 minutes, 15 minutes or 1 hour, then settles to 1 or 0. Several new rounds open every hour, on SOL, BTC and ETH, staked in devnet USDC or SOL. That shape is hard for the usual market designs.

## Why the alternatives do not fit

| Design | Problem for a 5–60 minute binary round |
| --- | --- |
| **Order book** (CLOB) | Needs makers quoting both sides of every new market, every few minutes. Most books would be empty, and a player on a phone sees no price. |
| **LMSR** | The house subsidy is a fixed loss bound, but depth stays constant up to expiry. With one minute left the outcome is nearly known, and the market maker is picked off. |
| **Constant-product AMM** | Same fixed-depth problem. LPs bleed most of the deposit in the last minutes (loss-versus-rebalancing). |
| **Parimutuel** | No price until the pool closes. You cannot see your payout when you commit, and you cannot exit early. |

## What pm-AMM does differently

pm-AMM is Paradigm's "uniform AMM" for prediction markets ([paper](https://www.paradigm.xyz/writing/pm-amm)), deployed on Solana by Spark / $PREDICT (program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`). It prices the outcome token as if the underlying score follows Gaussian noise, and in its dynamic form **liquidity shrinks as expiry approaches**: `L_eff = L₀ · √(T − t)`. For Porps that means:

- **Live odds from the first second.** Every round opens at 50/50 with a small house deposit (15 USDC for 5m rounds, 25 USDC / 0.02 SOL for 15m rounds, 40 USDC / 0.04 SOL for 1h rounds), and a 10 USDC call moves the price only a little.
- **Late trades pay for their information.** As the round runs down, the pool thins out, so a trade in the final minutes moves the price a lot instead of draining the LP.
- **Predictable LP loss.** The LP's loss is spread roughly evenly over the round. That is what lets **one house vault seed every round** without a market maker, and why always-on short rounds are practical.

Porps adds a 60-second pre-close trading halt on top.

## How Porps uses it

| Step | pm-AMM instruction(s) | Where |
| --- | --- | --- |
| Open | `initializeMarket` at 50/50 with the Pyth strike in the name, plus `depositLiquidity` from the house vault. An SPL Memo audit record goes in the same transaction. | `markets/keeper/src/keeper.ts` |
| Quote | Same curve math as the program (`quoteSwap`), 2% fee and price impact included, shown before signing | `markets/web/src/lib/pm-amm-helpers.ts` |
| Trade | `swap` USDC or wSOL ↔ YES (UP) / NO (DOWN), signed by the burner or the connected wallet | `markets/web/src/lib/pm-amm-helpers.ts` |
| Settle | `withdrawLiquidity`, then `resolveMarket` with the first Pyth print at or after close (plus a memo), then `claimLpResiduals` | `markets/keeper/src/keeper.ts` |
| Claim | `claimWinnings`: 1.00 USDC or SOL per winning share | Positions screen |

**Fees.** pm-AMM charges 2% on the collateral leg of each trade. We checked the split on chain: 1% goes to the pm-AMM DAO and 1% to the market creator, which is the Porps house vault. Each trade therefore leaves a transfer in the creator's token account, and that is how Porps counts trades, traders, volume and fees from chain.

## Trust model

pm-AMM resolution is authority-only. Current USDC/SOL rounds use the keeper wallet as the authority, and every open and resolve carries a Pyth memo (feed account, feed id, raw price, exponent, confidence, publish time) that the receipt screen re-checks. Our `porps_resolver` Anchor program (`7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s`) makes a PDA the market authority, so resolve is permissionless and Pyth-verified on chain, with an Audit PDA. It settled the SOL and BTC rounds on 5–7 Dec, which were opened with the earlier mock USDC. Re-pointing it at the USDC and wSOL rounds is next on the roadmap.
