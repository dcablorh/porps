# Relayer, keeper and history (`services/relayer`)

One Node/TypeScript process (Hono) does three jobs. Turn them on or off with `RUN_RELAYER` and `RUN_KEEPER`.

## 1. Gasless relayer: `POST /v1/sponsor`

**Signing order: the wallet signs first, then the relayer.**

1. The app gets `feePayer` from `GET /v1/config`.
2. The app builds the transaction with the relayer as fee payer and the player as the instruction signer.
3. The wallet signs over Mobile Wallet Adapter (`signTransactions`, no broadcast).
4. The app POSTs `{ transaction: <base64 wire tx> }`.
5. The relayer validates the transaction, adds its fee-payer signature, simulates it with `sigVerify`, submits it, waits for `confirmed`, and returns `{ signature }`.

Why wallet-first:
- The relayer only ever signs a final message whose player signature it has already verified.
- The wallet never signs a transaction that was pre-signed by someone else. Some wallets warn about that or refuse.
- The relayer's signature can't be lifted into a different message.

**Policy.** The relayer co-signs only when all of these hold:
- The relayer is account 0 (fee payer) and appears in **no** instruction's account list. It can't be the bettor, a transfer source or any writable account.
- There are exactly 2 signers: the relayer and the player.
- There are no address lookup tables, and the transaction is legacy or v0.
- Every instruction is SOLGO or ComputeBudget. There is exactly one SOLGO instruction, and it is from the allowlist: `open_position`, `open_moonshot`, `open_lucky`, `reveal_lucky`, `settle_position` or `refund_expired`. For opens, the `user` must be the signing player.
- The compute unit limit is ≤ `MAX_COMPUTE_UNIT_LIMIT` and the price is ≤ `MAX_COMPUTE_UNIT_PRICE`. No other ComputeBudget instructions are allowed.
- The player's signature is present and valid, and the relayer slot is empty.
- The per-wallet rate limit holds (`RATE_LIMIT_PER_MINUTE` and `RATE_LIMIT_PER_DAY`). Over the limit the relayer answers 429.
- The fee payer holds at least `MIN_FEE_PAYER_LAMPORTS`. Below that it answers 503, and the app falls back to sending directly.
- Simulation succeeds. A failed simulation returns 422 with the program logs.

The player still pays the stake and the refundable position rent. Only the network fee
(5,000 lamports per signature, so 10,000 per sponsored transaction) is sponsored.

## 2. Keeper

Every `KEEPER_INTERVAL_MS`, the keeper runs `getProgramAccounts` (filtered by the Position
discriminator) and handles each live position:

| Situation | Action |
|---|---|
| Expired, and the price account has a verified price with `publish_time ≥ expiry` within `max_staleness` | `settle_position` |
| Moonshot not yet expired, and the current fresh price liquidates it | `settle_position` (early liquidation) |
| Lucky still `PENDING_REVEAL` 30 s after open | `settle_position` (forfeit). The reveal needs the player's secret, so the app does it. |
| Oracle stale and `now ≥ expiry + REFUND_GRACE_SECS` | `refund_expired` |

The price account is the asset's pinned `pyth_feed`. If the asset is unpinned, the keeper uses
`PRICE_ACCOUNTS` (`"0:<addr>,1:<addr>"`), and otherwise the SOL/USD push feed for asset 0.

The Position nonce comes from the relayer's cache (for sponsored opens) or from the position's
creating transaction. If a settle fails (for example clock skew), the keeper retries after 10 s.

*Not done yet:* posting a fresh Hermes update through the Pyth receiver when the push feed
is slow. On devnet the SOL/USD push feed updates often enough for 20 s+ bets. A slow feed
only delays settlement, and the refund path covers a dead feed.

## 3. History: `GET /v1/history?user=<address>`

Positions are closed on settle, so finished bets only exist as events. The indexer reads:
- a startup backfill over the program's recent signatures,
- a live `logsSubscribe` on the program,
- the keeper's and relayer's own transactions,
- Position snapshots from keeper scans (direction, strike, band).

It returns entries with `status`, `stake`, `payout`, `settleSig`, `lucky` and so on. Set
`HISTORY_FILE` to persist them across restarts.

## Other endpoints

- `GET /health`: fee-payer balance, sponsored count, recent keeper actions, history size.
- `GET /v1/config`: fee payer, program ID, signing order, caps and the allowlist.

## Run

```bash
cd services/relayer
pnpm install --ignore-workspace
cp .env.example .env      # then edit; the keypair stays outside the repo
set -a; . ./.env; set +a
pnpm start                # relayer + keeper on :8787
# or: pnpm relayer  /  pnpm keeper
```

Generate the fee payer once with `solana-keygen new -o /home/box/solgo-keys/relayer.json`, then fund it with devnet SOL.

## Local end-to-end test

```bash
cd services/relayer
scripts/local-validator.sh ../../app/anchor/target/deploy/solgo.so /workspace/solgo-local-svc &   # RPC :8999
pnpm e2e:local            # ~7 min including the refund grace; SKIP_REFUND=1 for ~2 min
```

The validator gets the program plus two forged Pyth accounts (local testing only). A
fresh player is funded with only its stakes and rent, and it opens six bets through the
relayer: UpDown, Range, Moonshot, two Lucky bets (one revealed via a sponsored `reveal_lucky`)
and a BTC Range on a feed that goes stale. The script never calls settle. It checks:
- the keeper settles, forfeits or refunds every bet, and each account closes;
- the outcomes appear in `/v1/history`;
- the player's final balance equals funding − stakes + payouts, so zero fees;
- abusive transactions get 400 and the rate limit gets 429.

## Running it persistently (devnet demo box)

`services/relayer/scripts/run-supervised.sh` restarts the relayer + keeper on crash (logs in `~/solgo-run/logs/relayer.log`,
history index in `~/solgo-run/history.json`, no key material in the script; the fee-payer path is passed by env).
`run-tunnel.sh` does the same for a cloudflared quick tunnel (`--protocol http2`; the URL changes on every restart and is
written to `~/solgo-run/tunnel-url.txt`).

```bash
setsid nohup ~/solgo-keys/run-relayer.sh >/dev/null 2>&1 </dev/null &   # copies of the scripts above
setsid nohup ~/solgo-keys/run-tunnel.sh  >/dev/null 2>&1 </dev/null &
RELAYER_URL=https://<tunnel>.trycloudflare.com pnpm devnet:check          # end-to-end through the public URL
```

Extra endpoint: `GET /v1/leaderboard?since=<unix>` (net PLAY per wallet from the event index, used by the web landing).

## Daily loss limit and prices

* The limit is enforced client-side in the single send path (`loss-limit.ts`): net loss since 00:00 Accra from this
  endpoint's history plus stake still at risk. It is a player-protection feature, not a security boundary.
* The app reads the live price from the on-chain Pyth push feed. `hermes.pyth.network` has required an API key since
  2026-08-26, and keys cannot ship in an app bundle.

## Vercel deployment (serverless relayer + static web)

* Relayer: project `solgo-relayer`, https://solgo-relayer.vercel.app. Built with `services/relayer/vercel/build.sh`
  (esbuild bundle of `src/vercel.ts` into one Node function, deployed from local files). Env: `FEE_PAYER_SECRET_KEY`
  (Sensitive), `RPC_URL`, rate limits, `CORS_ORIGINS` (the web domains; native apps send no Origin), `RUN_KEEPER=false`.
* Web: project `solgo`, https://solgo-app.vercel.app (built with `app/scripts/build-web.sh https://solgo-relayer.vercel.app`).
* The keeper is NOT on Vercel: it runs on the box (`run-relayer.sh`) with the same fee payer. History and leaderboard on
  Vercel are rebuilt from program events per warm instance (10s cache, nothing persisted). The first request on a cold
  instance takes several seconds. Rate limits are per instance.
