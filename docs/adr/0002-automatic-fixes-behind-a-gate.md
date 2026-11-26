# 0002 — Automatic fixes only when reversible and confident

**Status:** accepted

## Context

Fixing a stuck order fast is what saves the carrier cutoff; fixing it wrongly wastes the time and can do damage (shipping a held order, changing master data, booking another carrier).

## Decision

Four fixes may run automatically: retry the carrier label, move a pick task to a working port, emergency refill of an AutoStore bin, release an order into the next pick run. They run only when the diagnosis confidence is at least `confidence_gate` (0.8). Everything else needs a named person, and the API records the name with the fix.

## Consequences

- Without the gate, automatic fixes act on log gaps: wrong fixes rise about 3.5 times on dev seeds, for a small saving in support time and no gain in cutoffs.
- `release_now` is refused for an order with a hold on its header, whatever the diagnosis says.
