# 0001 — Diagnose from the order state and the event log, with rules

**Status:** accepted

## Context

A stuck order has one cause the desk must name before anyone acts. The event log has the error codes but loses events; the WMS order header and item master are reliable but do not say why an order stopped.

## Decision

`diagnose()` reads the order status from the header, then looks for the stage's key event in the log (`ALLOCATION_FAILED`, `PORT_DOWN`, `SHORT_PICK`, `LABEL_FAILED`, `HOLD_SET`). When the event is missing, it checks the state (bin stock, item weight, hazmat flag against the carrier service, hold flag). Each result carries a confidence and the evidence lines. When neither source settles it, the confidence drops below the gate and a person investigates.

## Consequences

- Diagnoses are explainable to a customer-service agent and testable line by line.
- The ablation that reads only the log released 30 credit-held orders across the dev seeds; the state check prevents that.
- Unknown causes come back unclear rather than guessed. A language model could draft the customer reply on top of this; it does not decide.
