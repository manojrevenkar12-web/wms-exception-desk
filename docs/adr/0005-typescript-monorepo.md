# 0005 — One TypeScript codebase: domain package, NestJS API, Angular dashboard

**Status:** accepted

## Decision

The domain logic is a framework-free TypeScript package used by both the NestJS API and the simulation, so the rules the API applies are the rules the results measure. NestJS exposes REST for integrations and GraphQL for screens that need one order with its events in a single round trip. Angular uses standalone components and signals; screens are feature folders.

## Consequences

- One `npm ci`, one test command, one container image that serves API and dashboard.
- The domain package has no NestJS or Angular imports, so it can be reused in a worker or a CLI.
