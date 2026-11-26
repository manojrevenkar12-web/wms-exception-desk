# AGENTS.md

Instructions for any coding agent working in this repository.

## What this is

An exception desk for a warehouse WMS with an AutoStore-style system, measured on a simulated distribution centre. npm workspaces:

- `packages/domain` — TypeScript, no framework: the simulated day, event logs, diagnosis rules, fix catalog, refill policies, designs, the seed runner and the report.
- `apps/api` — NestJS: REST (`/api`) and GraphQL (`/graphql`) over the live desk; serves the built dashboard.
- `apps/web` — Angular (standalone components, signals): control tower, order drawer, results.

## Invariants

1. **Code decides from facts it can name.** Every diagnosis carries the evidence it rests on. A missing fact lowers the confidence; it is never guessed away.
2. **Read the order state before acting.** A credit hold on the order header blocks `release_now`, in the simulation and in the API.
3. **Only reversible fixes run automatically**, and only at or above `confidence_gate` in `config/desk.yaml`. Fixes that touch money, master data or physical stock need a named person (`confirmedBy`).
4. **Every design sees the same day.** Random draws are `unit(seed, ...key)` and never depend on the design being scored. The answer key comes from the simulated world, never from the desk.
5. **Held-out seeds run once.** `results/heldout/LOCK.json` records the code and config hash. Do not delete it to re-run.
6. **Generated files are never edited by hand:** the README block between `results:start` and `results:end`, and `reports/RESULTS.md`. CI fails if they are stale.
7. **Settings in config, assumptions labelled.** Rates and minutes that are assumed live under `assumptions:` in `config/lab.yaml` and get a line in the README's Limits.
8. **Frontend:** feature folders, tokens in `src/styles.css` and `core/tokens.ts`, no magic numbers in components; every screen handles loading, error and empty; animate `transform` and `opacity` only and respect reduced motion.

## Commands

```bash
npm ci
npm test
npm run sim -- --split dev
npm run report            # add -- --check in CI
npm run build && npm start
```
