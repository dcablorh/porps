# SOLGO relayer + keeper

Gasless fee sponsorship (`POST /v1/sponsor`), automatic settlement (keeper), and bet history (`GET /v1/history`) for the SOLGO program.
Full docs: [../../docs/relayer.md](../../docs/relayer.md).

```bash
pnpm install --ignore-workspace
cp .env.example .env && set -a && . ./.env && set +a
pnpm start            # relayer + keeper
pnpm typecheck
pnpm e2e:local        # needs scripts/local-validator.sh running (see docs)
```
