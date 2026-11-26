# 0003 — Refill AutoStore bins for the next wave, not by a fill level

**Status:** accepted

## Context

A min/max rule refills bins that fell below 20% of capacity. A bin at 30% can still be emptied by the next wave; the order then fails allocation while the pallet reserve is full.

## Decision

Before each wave, refill every bin whose stock is below the wave's demand plus a small safety, most short first, within the same refill capacity per wave that min/max gets. Fast movers are slotted into enough bins for about two waves.

## Consequences

- On dev seeds, AutoStore lines short at allocation fall from about 39 to about 5 per 1,000 lines with about the same number of refill moves.
- The policy needs the wave's lines before release, which a WMS has.
