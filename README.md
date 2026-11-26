# wms-exception-desk

**An exception desk for a warehouse running a WMS with an AutoStore-style goods-to-person system.** It finds orders that are stuck before shipping, explains why from the WMS order header and the event log, and fixes them: safe fixes run on their own, the rest go to a named person. Built in TypeScript end to end: **Angular** dashboard, **NestJS** service with **REST and GraphQL**, unit and integration tests, Docker, Kubernetes and CI.

Everything is measured on a simulated distribution centre: 1,500 orders a day across three carriers with different cutoffs, eight AutoStore ports, manual aisles for bulky items, and an answer key for every order. Seven designs are compared on the same days.

![Control tower](docs/screenshots/control-tower.png)

## The problem

A warehouse management system moves most orders from wave release to truck without anyone looking. The expensive ones are the few that stop: a bin in the AutoStore is empty while the pallet reserve is full, a port goes down, a short pick, an item created without a weight so the carrier rejects the label, a hazmat item booked on a service that cannot carry it, a credit hold, an order that wave planning skipped. Today someone finds them in a backlog report, opens the WMS, the warehouse control system and the carrier portal, and works out the cause by hand. By then the carrier has often left.

Customer-service teams at WMS vendors answer exactly this question for their customers every day: *why has this order not shipped, and what fixes it?*

## How it works

```
 WMS order header (status, hold, lines, bin stock, carrier service)  ─┐
 event log (wave, allocation, pick, port, label events; with gaps)   ─┤
                                                                      ▼
                                      ┌────────────────────────────────────────┐
                                      │ diagnose()          rules, not a model │  cause, confidence, evidence
                                      └────────────────────────────────────────┘
                                                                      │
                          confidence ≥ 0.8 and the fix is reversible? │
                    ┌──────────────── yes ────────────────────────────┴───── no ────────────┐
                    ▼                                                                       ▼
   automatic: retry label · move to a working port ·            a named person: finance releases a hold ·
   emergency refill · release into the next pick run            cycle count · enter the weight · change service
```

- **Read the state, not only the log.** The order header says whether there is a hold, the item master whether a weight is missing, the bin stock whether the AutoStore is short. The event log adds the error codes, but it has gaps.
- **Doubt goes to a person.** A diagnosis below the confidence gate, or any fix that touches money, master data or physical stock, needs a name. The API refuses it otherwise (`403 needs_person`), and refuses outright to release an order with a credit hold (`403 blocked_by_hold`).
- **Wave-aware refill.** Before each wave, refill the AutoStore bins that wave will pick from, instead of the bins that fell below 20%. Same refill capacity per wave for both policies.

| Part | Where |
|---|---|
| Simulated warehouse day, faults, event logs with gaps, answer key | `packages/domain/src/world.ts`, `cases.ts` |
| Diagnosis rules and the fix catalog | `packages/domain/src/diagnosis.ts`, `fixes.ts` |
| Refill policies | `packages/domain/src/replenishment.ts` |
| Designs, people's queue, cutoffs | `packages/domain/src/run.ts` |
| Live desk for the API (one day frozen at 15:10) | `packages/domain/src/live.ts` |
| NestJS: REST controllers, GraphQL resolver, validation | `apps/api/src` |
| Angular: control tower, order drawer, results | `apps/web/src/app/features` |
| Decisions | `docs/adr/` |

## Results

<!-- results:start -->
- **Orders that miss their carrier cutoff after getting stuck**: 3.0 per 1,000 orders with the desk, against 22.9 today.
- **Time before anyone notices a stuck order**: median 15 minutes, against 60 today, when the shift lead reads the backlog report.
- **Customer-service time**: 2.2 hours per 1,000 orders against 17.1; 48% of stuck orders are fixed without a person.
- **Wave-aware refill**: 6.1 AutoStore lines short at allocation per 1,000 lines, against 41.8 with min/max, using 24.0 refill moves instead of 23.6.
- **What the guards are for**: without the confidence gate, wrong automatic fixes rise from 0.2 to 0.7 per 1,000 orders; reading the log without the order header, the desk released 44 credit-held orders across 20 seeds (the platform: 0).

Split: **heldout** · seeds: 20 · code `d4234b0dfbd655cc` · config `c9cc3991ec754dd6`. Each seed is 5 warehouse days of 1,500 orders. Mean ± standard deviation across seeds; every design saw the same orders, faults and log gaps.

#### Designs

| Design | Missed cutoff / 1k orders | Stuck orders / 1k | Minutes unnoticed (median) | Support hours / 1k | Fixed automatically | Wrong fixes / 1k | Credit holds released |
|---|---:|---:|---:|---:|---:|---:|---:|
| Today: backlog reports, people read the logs, min/max refill | 22.9 ± 2.7 | 147.4 ± 23.7 | 60 | 17.1 ± 1.3 | 0% | 6.0 ± 1.1 | 0 |
| Today, with wave-aware refill only | 20.7 ± 2.1 | 77.1 ± 13.2 | 62 | 16.7 ± 0.9 | 0% | 5.6 ± 0.9 | 0 |
| Desk finds and explains; a person applies every fix | 5.9 ± 1.5 | 147.4 ± 23.7 | 10 | 8.1 ± 0.9 | 0% | 0.2 ± 0.2 | 0 |
| Desk + safe fixes run automatically | 5.3 ± 1.2 | 147.4 ± 23.7 | 10 | 2.0 ± 0.3 | 75% | 0.2 ± 0.2 | 0 |
| Desk + safe auto-fixes + wave-aware refill | 3.0 ± 1.0 | 77.1 ± 13.2 | 15 | 2.2 ± 0.2 | 48% | 0.2 ± 0.2 | 0 |
| Ablation: auto-fix without the confidence gate | 3.0 ± 1.0 | 77.1 ± 13.2 | 15 | 1.7 ± 0.2 | 51% | 0.7 ± 0.3 | 0 |
| Ablation: diagnosis from the event log only, no order-state check | 3.1 ± 1.1 | 77.1 ± 13.2 | 15 | 2.8 ± 0.4 | 47% | 0.8 ± 0.4 | 44 |

#### Refill policy

| Policy | AutoStore lines short at allocation / 1k lines | Refill moves / 1k lines |
|---|---:|---:|
| Min/max (refill bins at 20%) | 41.8 ± 8.7 | 23.6 ± 2.0 |
| Wave-aware (refill what the next wave needs) | 6.1 ± 4.8 | 24.0 ± 1.4 |

#### By cause (pooled over seeds)

| Cause | Stuck today | Missed today | Stuck, platform | Missed, platform | Fix | Automatic |
|---|---:|---:|---:|---:|---|---|
| wave not released | 1250 | 509 | 1250 | 25 | release now | yes |
| credit hold | 614 | 0 | 614 | 0 | finance releases the hold | no, a person |
| stock short asrs | 13196 | 777 | 1973 | 114 | emergency refill | yes |
| inventory mismatch | 1059 | 599 | 1178 | 83 | cycle count, reallocate | no, a person |
| port down | 3109 | 103 | 3396 | 97 | move to a working port | yes |
| missing master data | 781 | 382 | 854 | 28 | enter the weight | no, a person |
| hazmat service | 580 | 312 | 631 | 75 | book a hazmat service | no, a person |
| carrier label error | 1528 | 752 | 1662 | 34 | retry the label | yes |

#### Dev vs held-out (platform)

| Metric | Dev | Held-out |
|---|---:|---:|
| Missed cutoff / 1k orders | 2.9 | 3.0 |
| Support hours / 1k orders | 2.1 | 2.2 |
| Fixed automatically | 47% | 48% |
<!-- results:end -->

## Dashboard

| Order drawer: log, evidence, fix, who applies it | Results |
|---|---|
| ![Order drawer](docs/screenshots/order-drawer.png) | ![Results](docs/screenshots/results.png) |

Every screen has a loading skeleton, an error state with retry, and an empty state. Motion is limited to page-load reveals, the drawer and bar growth, uses `transform` and `opacity` only, and respects reduced motion.

## API

REST under `/api`, GraphQL at `/graphql`.

```bash
curl localhost:3000/api/desk/summary
curl 'localhost:3000/api/exceptions?cause=carrier_label_error'
curl localhost:3000/api/orders/O7-0-00151
curl -X POST localhost:3000/api/orders/O7-0-00151/fix -H 'content-type: application/json' -d '{"action":"retry_label"}'
curl -X POST localhost:3000/api/orders/O7-0-00001/fix -H 'content-type: application/json' -d '{"action":"fix_master_data","confirmedBy":"A. Weber"}'
```

```graphql
query { exceptions(cause: "port_down") { orderId carrier cutoff minutesToCutoff cause confidence evidence suggestedAction automatic } }
mutation { applyFix(input: { orderId: "O7-0-00151", action: "retry_label" }) { effective status readyAt makesCutoff message } }
```

## Run it

```bash
npm ci
npm test                            # domain (Vitest), API (Jest + supertest), dashboard (Karma, headless Chrome)
npm run sim -- --split dev          # 10 seeds x 5 days, about 10 seconds
npm run report                      # regenerates the block above and reports/RESULTS.md
npm run build && npm start          # API and dashboard on http://localhost:3000
npm run explain -- O7-0-00001       # one order: log, state, diagnosis, the answer key

docker compose up --build           # the same, in one container
kubectl apply -f deploy/k8s/        # Deployment, Service, Ingress with health probes
```

For dashboard development, `npm start -w @wms/web` serves Angular on :4200 with a proxy to the API on :3000.

## Limits

Read these before quoting a number.

- **Everything is simulated.** The warehouse, orders, faults, port outages and people are generated; fault rates, log-gap rate, manual-investigation accuracy and minutes per task are assumed and listed under `assumptions` in `config/lab.yaml`.
- **One incident per order.** An order is blocked by the first problem on its path; real orders can have two.
- **The diagnosis is rules over a known set of causes.** A cause the rules do not know comes back as unclear, with low confidence, and goes to a person. There is no language model in the loop.
- **Credit holds are excluded from missed cutoffs.** A hold that finance keeps is the right outcome; the metric that matters for them is whether anything released one without approval.
- **Refill is simplified:** a refill completes before the wave picks, the pallet reserve never runs out, and both policies get the same number of refill moves per wave.
- **The live desk keeps its state in memory** and serves one frozen moment of one simulated day; a real deployment would read the WMS and the carrier APIs.

## License

MIT
