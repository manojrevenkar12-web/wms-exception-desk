/**
 * npm run sim -- --split dev|heldout     run every design on the seeds (held-out runs once)
 * npm run report [-- --check]           regenerate README results and reports/RESULTS.md
 * npm run explain -- ORDER_ID [--seed N --day D]   one order: log, state, diagnosis, the truth
 */
import { mkdirSync } from "node:fs";
import { join, relative } from "node:path";
import { buildCases, orderState } from "./cases";
import { loadConfig, ROOT } from "./config";
import { diagnose } from "./diagnosis";
import { HeldoutLocked, runSplit } from "./lab";
import { replenish } from "./replenishment";
import { buildAll, check } from "./report";
import { toHhmm } from "./time";
import { generateDay } from "./world";

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

export function main(argv = process.argv.slice(2)): number {
  const cmd = argv[0];
  if (cmd === "sim") {
    const split = (arg("split", "dev") as "dev" | "heldout") ?? "dev";
    try {
      const f = runSplit(split);
      console.log(`${split}: ${relative(ROOT, f)} written`);
      return 0;
    } catch (e) {
      if (e instanceof HeldoutLocked) {
        console.error(`refused: ${e.message}`);
        return 2;
      }
      throw e;
    }
  }
  if (cmd === "report") {
    mkdirSync(join(ROOT, "reports"), { recursive: true });
    if (argv.includes("--check")) {
      const stale = check();
      for (const p of stale) console.log(`stale: ${relative(ROOT, p)}`);
      return stale.length ? 1 : 0;
    }
    for (const p of buildAll().keys()) console.log(`wrote ${relative(ROOT, p)}`);
    return 0;
  }
  if (cmd === "explain") {
    const cfg = loadConfig();
    const id = argv[1];
    const seed = Number(arg("seed", String(cfg.lab.live.seed)));
    const dayNo = Number(arg("day", String(cfg.lab.live.day)));
    const day = generateDay(seed, dayNo, cfg);
    const replen = replenish(day, "wave_aware", cfg);
    const c = buildCases(day, replen, cfg).find((x) => x.order.id === id);
    if (!c) {
      console.error(`no order ${id} on seed ${seed}, day ${dayNo}`);
      return 1;
    }
    const state = orderState(c, day, replen.shortages, cfg.warehouse.carriers);
    for (const e of c.events) console.log(`${toHhmm(e.t)}  ${e.type.padEnd(18)} ${JSON.stringify(e.data)}`);
    console.log(JSON.stringify({ state, diagnosis: c.incident ? diagnose(state, c.events) : null, truth: c.incident }, null, 2));
    return 0;
  }
  console.error("usage: sim --split dev|heldout | report [--check] | explain ORDER_ID [--seed N --day D]");
  return 1;
}

if (require.main === module) process.exit(main());
