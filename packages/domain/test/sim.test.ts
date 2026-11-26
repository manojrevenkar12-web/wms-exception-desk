import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCases } from "../src/cases";
import { loadConfig } from "../src/config";
import { HeldoutLocked, runSplit } from "../src/lab";
import { FixRejected, LiveDesk } from "../src/live";
import { replenish } from "../src/replenishment";
import { DESIGNS, runDay, runSeed } from "../src/run";
import { generateDay } from "../src/world";

const cfg = loadConfig();
type M = Record<string, { mean?: number } & Record<string, unknown>>;

describe("the simulated day", () => {
  it("is the same for the same seed", () => {
    const a = generateDay(3, 0, cfg);
    const b = generateDay(3, 0, cfg);
    expect(a.orders.map((o) => o.id + o.carrier + o.wave)).toEqual(b.orders.map((o) => o.id + o.carrier + o.wave));
    expect([...a.planted]).toEqual([...b.planted]);
  });

  it("plants faults at the configured rates, roughly", () => {
    const days = Array.from({ length: 5 }, (_, d) => generateDay(11, d, cfg));
    const n = days.reduce((a, d) => a + d.orders.length, 0);
    const labels = days.reduce((a, d) => a + [...d.planted.values()].filter((p) => p.cause === "carrier_label_error").length, 0);
    expect(labels / n).toBeGreaterThan(0.006);
    expect(labels / n).toBeLessThan(0.02);
  });

  it("wave-aware refill shorts fewer AutoStore lines than min/max on the same day", () => {
    const day = generateDay(4, 0, cfg);
    const mm = replenish(day, "minmax", cfg);
    const wa = replenish(day, "wave_aware", cfg);
    expect(wa.shortages.size).toBeLessThan(mm.shortages.size);
    expect(mm.asrsLines).toBe(wa.asrsLines);
  });

  it("log gaps remove exactly the key evidence event", () => {
    const day = generateDay(5, 0, cfg);
    const cases = buildCases(day, replenish(day, "minmax", cfg), cfg);
    const gapped = cases.filter((c) => c.incident?.evidenceMissing && c.incident.cause === "carrier_label_error");
    expect(gapped.length).toBeGreaterThan(0);
    for (const c of gapped) expect(c.events.some((e) => e.type === "LABEL_FAILED")).toBe(false);
  });

  it("every design sees the same incidents except where the refill policy differs", () => {
    const day = generateDay(6, 0, cfg);
    const a = runDay(day, DESIGNS.find((d) => d.name === "today")!, cfg).outcomes.filter((o) => o.cause !== "stock_short_asrs");
    const b = runDay(day, DESIGNS.find((d) => d.name === "desk_assist")!, cfg).outcomes.filter((o) => o.cause !== "stock_short_asrs");
    expect(a.map((o) => o.orderId + o.cause)).toEqual(b.map((o) => o.orderId + o.cause));
  });
});

describe("designs on one seed", () => {
  let r: Record<string, M>;
  beforeAll(() => {
    r = runSeed(2, { ...cfg, lab: { ...cfg.lab, days_per_seed: 2 } }) as unknown as Record<string, M>;
  });
  const v = (d: string, k: string) => r[d][k] as unknown as number;

  it("the desk finds stuck orders sooner and misses fewer cutoffs than today", () => {
    expect(v("desk_assist", "minutes_unnoticed")).toBeLessThan(v("today", "minutes_unnoticed"));
    expect(v("platform", "missed_per_1k")).toBeLessThan(v("today", "missed_per_1k") / 2);
  });

  it("automatic fixes save customer-service time", () => {
    expect(v("desk_autofix", "support_hours_per_1k")).toBeLessThan(v("desk_assist", "support_hours_per_1k"));
    expect(v("platform", "automatic_share")).toBeGreaterThan(0.2);
  });

  it("the platform never releases a credit hold; the log-only ablation can", () => {
    expect(v("platform", "held_released")).toBe(0);
    expect(v("today", "held_released")).toBe(0);
    expect(v("no_gate", "wrong_actions_per_1k")).toBeGreaterThanOrEqual(v("platform", "wrong_actions_per_1k"));
  });
});

describe("live desk", () => {
  it("lists stuck orders soonest cutoff first, with evidence", () => {
    const desk = new LiveDesk(cfg);
    const xs = desk.exceptions();
    expect(xs.length).toBeGreaterThan(10);
    for (let i = 1; i < xs.length; i++) expect(xs[i].minutesToCutoff).toBeGreaterThanOrEqual(xs[i - 1].minutesToCutoff);
    expect(xs.every((x) => x.evidence.length > 0)).toBe(true);
  });

  it("refuses person-only fixes without a name and releasing a held order", () => {
    const desk = new LiveDesk(cfg);
    const mm = desk.exceptions({ cause: "missing_master_data" })[0];
    expect(() => desk.applyFix(mm.orderId, "fix_master_data")).toThrow(FixRejected);
    expect(desk.applyFix(mm.orderId, "fix_master_data", "A. Weber").effective).toBe(true);
    const held = desk.exceptions({ cause: "credit_hold" })[0];
    expect(() => desk.applyFix(held.orderId, "release_now")).toThrowError(/finance/);
  });

  it("an effective fix moves the order; a wrong one leaves it stuck", () => {
    const desk = new LiveDesk(cfg);
    const label = desk.exceptions({ cause: "carrier_label_error" }).find((x) => x.confidence >= 0.9)!;
    expect(desk.applyFix(label.orderId, "reassign_port").effective).toBe(false);
    const ok = desk.applyFix(label.orderId, "retry_label");
    expect(ok.effective).toBe(true);
    expect(desk.order(label.orderId)!.status).toBe("moving");
    expect(desk.order(label.orderId)!.events.map((e) => e.type)).toContain("FIX_INEFFECTIVE");
  });
});

describe("held-out lock", () => {
  it("runs once and then refuses", () => {
    const dir = mkdtempSync(join(tmpdir(), "heldout-"));
    const runner = (s: number) => runSeed(s, { ...cfg, lab: { ...cfg.lab, days_per_seed: 1 } });
    runSplit("heldout", { outDir: dir, seeds: [901], runner });
    expect(JSON.parse(readFileSync(join(dir, "LOCK.json"), "utf8")).seeds).toEqual([901]);
    expect(() => runSplit("heldout", { outDir: dir, seeds: [901], runner })).toThrow(HeldoutLocked);
  });
});

describe("generated report", () => {
  it("is current with the committed results", async () => {
    const { existsSync } = await import("node:fs");
    const { ROOT } = await import("../src/config");
    if (!existsSync(join(ROOT, "results", "dev", "results.json"))) return;
    const { check } = await import("../src/report");
    expect(check()).toEqual([]);
  });

  it("the domain package imports no framework", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const dir = join(__dirname, "..", "src");
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), "utf8")).not.toMatch(/@nestjs|@angular/);
  });
});
