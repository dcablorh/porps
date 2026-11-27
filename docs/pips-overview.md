# PIPS (playpips.fun) — What it is, and what porting it to Solana means

> Analysis based on: the public product description, the waitlist page, press coverage (KuCoin), and the frontend bundle structure (Vite/React + Privy + Sui libs).

## The idea in one line
PIPS = "a trading platform disguised inside a 3D virtual game console". The user never sees charts or order books; they press buttons and turn knobs, and the bets are opened and settled against a real trading protocol behind the scenes.

## Game modes (the actual product)
| Mode | What the player does | Settlement logic |
|---|---|---|
| **Range** | Picks a price range; narrower range = higher multiplier | Wins if price stays inside the range until expiry |
| **Moonshot / Up or Down** | Bets on direction and size of the move | Direction + price threshold at expiry |
| **Lucky** | Spins reels that give a random strike price and multiplier | Follows the live chart until settlement |
| **Arcade** | Separate off-chain skill games | Entertainment/points, not price settlement |

## The original architecture (on Sui)
- **Execution & settlement**: DeepBook (Sui's order book) — positions are created and settled through it.
- **Pricing**: Pyth price feeds — the settlement reference (price at expiry).
- **Wallet/auth**: Privy (embedded wallets) + viem (`toViemAccount`, `useActiveWallet`, `useWallets`).
- **Gas**: sponsored fees — the user doesn't need to hold SUI for gas.
- **Frontend**: React + Vite, Three.js/R3F (`ConsoleCanvas`), Framer Motion, sound and haptics (`sound`, `haptics`, `HapticOverlay`), tours/achievements (`tour`, `AchievementDetail`), a referral system (`referral`) and leaderboard.
- **Account/session**: `auth`, `api`, `queryOptions` (TanStack Query) — the public site is currently a waitlist page only; play sits behind login.

## Porting to Solana — component map
| Component on Sui | Solana equivalent |
|---|---|
| DeepBook (position open/settle) | A dedicated betting program (Anchor) that books wins/losses, or execution via an order book (OpenBook) / RPC book — simplest: a direct settlement program against Pyth |
| Pyth on Sui | **Pyth on Solana** (same protocol, native oracle accounts — an advantage on Solana) |
| Privy embedded wallets | Privy supports Solana embedded wallets — same experience |
| Sponsored gas (SUI) | Fee sponsorship via a relayer that signs as fee payer, or partial/free transactions — a user with no SOL can still play |
| DeepBook pool liquidity | Counterparty liquidity (operator/treasury) or AMM — the biggest architectural decision |
| Settlement (expiry) | A clockwork/on-chain cron, or an off-chain keeper calling a `settle` instruction with the Pyth price at expiry |

## Design decisions to settle before any code
1. **Who carries the risk?** PIPS looks like a price-betting platform against operator/protocol liquidity, not p2p exchange. On Solana: an Anchor program books the bet into a treasury (PDA) and pays from a multiplier pool — or match players against each other (much more complex).
2. **Multiplier and range bounds** — on-chain (fixed instructions) or computed off-chain in config and passed as arguments? (Best: hard caps on-chain + dynamic pricing off-chain.)
3. **Price source and dispute handling**: Pyth confidence interval, what happens on ties/price gaps, re-settlement if the oracle fails.
4. **Durations**: minute-scale bets need a reliable keeper and an incentive for whoever settles.
5. **Legal/compliance**: "PIPS has no token" is in their footer — and a multiplier betting model may be classified as a financial product; a jurisdiction decision.
6. **Referrals and leaderboard**: off-chain (indexing) or a simple PDA — start off-chain, it's easier.

## Suggested build order
1. Anchor program: `open_position` / `settle` against Pyth SOL/USD (Range and Up/Down first — simplest logic).
2. Settlement keeper + Bankrun tests.
3. Privy (Solana) + fee sponsorship.
4. Console UI (R3F) on top of the same API surface.
5. Lucky, Arcade, and referrals later.
