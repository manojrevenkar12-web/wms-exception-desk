# 0004 — Paired simulation, dev and held-out seeds

**Status:** accepted

## Decision

Every random draw is `unit(seed, ...key)` (FNV-1a + mulberry32), so each design sees the same orders, faults, port outages and log gaps; only the refill policy changes which bins run short. Ten dev seeds are for tuning. Twenty held-out seeds run once after the code is final; `results/heldout/LOCK.json` records the code and config hash and a second run is refused.

## Consequences

Differences between designs are paired comparisons. The README shows held-out numbers next to dev.
