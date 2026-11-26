/**
 * Runs every design on a split of seeds and writes results/<split>/results.json.
 * Held-out seeds run once: LOCK.json records the code and config they ran on.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, ROOT, type Config } from "./config";
import { DESIGNS, runSeed, type SeedMetrics } from "./run";

export class HeldoutLocked extends Error {}

function hashFiles(files: string[]): string {
  const h = createHash("sha256");
  for (const f of files.sort()) h.update(f.replace(ROOT, "")).update(readFileSync(f));
  return h.digest("hex").slice(0, 16);
}

export function codeHash(root = ROOT): string {
  const dir = join(root, "packages", "domain", "src");
  return hashFiles(readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => join(dir, f)));
}

export function configHash(root = ROOT): string {
  const dir = join(root, "config");
  return hashFiles(readdirSync(dir).filter((f) => f.endsWith(".yaml")).map((f) => join(dir, f)));
}

export interface Stat {
  mean: number;
  sd: number;
}

export interface Summary {
  [design: string]: { [metric: string]: Stat } & { by_cause?: unknown };
}

export function summarise(perSeed: Record<number, Record<string, SeedMetrics>>): Record<string, unknown> {
  const seeds = Object.keys(perSeed).map(Number);
  const out: Record<string, unknown> = {};
  for (const d of DESIGNS) {
    const first = perSeed[seeds[0]][d.name];
    const m: Record<string, unknown> = {};
    for (const k of Object.keys(first)) {
      if (k === "by_cause") continue;
      const xs = seeds.map((s) => perSeed[s][d.name][k] as number);
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      const sd = xs.length > 1 ? Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / xs.length) : 0;
      m[k] = { mean, sd };
    }
    const pooled: Record<string, { incidents: number; missed: number }> = {};
    for (const s of seeds) {
      for (const [cause, v] of Object.entries(perSeed[s][d.name].by_cause as Record<string, { incidents: number; missed: number }>)) {
        const p = (pooled[cause] ??= { incidents: 0, missed: 0 });
        p.incidents += v.incidents;
        p.missed += v.missed;
      }
    }
    m.by_cause = pooled;
    out[d.name] = m;
  }
  return out;
}

export function runSplit(split: "dev" | "heldout", opts: { root?: string; outDir?: string; seeds?: number[]; cfg?: Config; runner?: (seed: number) => Record<string, SeedMetrics> } = {}): string {
  const root = opts.root ?? ROOT;
  const cfg = opts.cfg ?? loadConfig(root);
  const dir = opts.outDir ?? join(root, "results", split);
  const lock = join(dir, "LOCK.json");
  if (split === "heldout" && existsSync(lock)) {
    const l = JSON.parse(readFileSync(lock, "utf8"));
    throw new HeldoutLocked(`held-out seeds already ran on code ${l.code_hash} / config ${l.config_hash}`);
  }
  const seeds = opts.seeds ?? cfg.lab.seeds[split];
  const runner = opts.runner ?? ((s: number) => runSeed(s, cfg));
  const perSeed: Record<number, Record<string, SeedMetrics>> = {};
  for (const s of seeds) perSeed[s] = runner(s);
  mkdirSync(dir, { recursive: true });
  const meta = { split, seeds, code_hash: codeHash(root), config_hash: configHash(root) };
  const file = join(dir, "results.json");
  writeFileSync(file, JSON.stringify({ ...meta, designs: DESIGNS.map(({ name, label }) => ({ name, label })), summary: summarise(perSeed) }, null, 2) + "\n");
  if (split === "heldout") writeFileSync(lock, JSON.stringify({ ...meta, note: "Held-out seeds run once. Do not delete this file to re-run." }, null, 2) + "\n");
  return file;
}
