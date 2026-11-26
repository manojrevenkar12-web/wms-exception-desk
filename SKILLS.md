# SKILLS.md

Repeatable tasks, written so a person or a coding agent can follow them.

## Add a cause of stuck orders

1. Add it to `CAUSES`, `STAGE_OF` and the planting in `packages/domain/src/world.ts`; give it a key event in `cases.ts` (`keyEvent`, `eventLog`).
2. Add a rule in `diagnosis.ts` that names its evidence, and a state fallback if the order header can show it.
3. Add its fix to `FIX` in `fixes.ts`. Automatic only if the fix is reversible and touches no money, master data or stock.
4. Add a diagnosis test, run `npm test -w @wms/domain`, then `npm run sim -- --split dev && npm run report`.

## Handle a customer ticket "order X has not shipped"

`npm run explain -- <ORDER_ID> --seed <N> --day <D>` prints the log, the order state, the diagnosis and the answer key. In the running service: `GET /api/orders/<id>`.

## Add a field to the API

Add it to the domain view (`live.ts`), the GraphQL type (`apps/api/src/desk/desk.types.ts`), the Angular type (`apps/web/src/app/core/types.ts`), and a test in `apps/api/test/api.spec.ts`.

## Run the held-out seeds (once)

Only when code and config are final: `npm run sim -- --split heldout && npm run report`. Commit `results/heldout/` including `LOCK.json`. A second run is refused.
