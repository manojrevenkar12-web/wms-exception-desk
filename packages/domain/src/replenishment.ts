/**
 * AutoStore bin replenishment, two policies:
 *   minmax      refill a bin when it is at or below min_fill of capacity (today's rule)
 *   wave_aware  before a wave is released, refill every bin whose stock is below that wave's demand
 * Lines that find their bin short when allocated become `stock_short_asrs` incidents.
 */
import type { Config } from "./config";
import type { Day } from "./world";

export type ReplenPolicy = "minmax" | "wave_aware";

export interface ReplenResult {
  /** orderId -> first line whose bin was short, with the stock the WMS showed */
  shortages: Map<string, { lineNo: number; sku: string; binQty: number; needed: number }>;
  moves: number;
  asrsLines: number;
}

export function replenish(day: Day, policy: ReplenPolicy, cfg: Config): ReplenResult {
  const { min_fill, safety_units, moves_per_wave } = cfg.lab.assumptions.replenishment;
  const stock = new Map(day.initialStock);
  const shortages: ReplenResult["shortages"] = new Map();
  let moves = 0;
  let asrsLines = 0;

  const byWave = new Map<number, typeof day.orders>();
  for (const o of day.orders) {
    const p = day.planted.get(o.id)?.cause;
    if (p === "credit_hold" || p === "wave_not_released") continue; // never released on time
    const list = byWave.get(o.wave) ?? [];
    list.push(o);
    byWave.set(o.wave, list);
  }
  for (const wave of [...byWave.keys()].sort((a, b) => a - b)) {
    const orders = byWave.get(wave)!;
    // Both policies share the same refill capacity per wave (ports and pallet moves are finite).
    let due: string[];
    if (policy === "minmax") {
      due = [...stock].filter(([sku, q]) => q <= min_fill * day.binCap.get(sku)!).sort((a, b) => a[1] / day.binCap.get(a[0])! - b[1] / day.binCap.get(b[0])!).map(([s]) => s);
    } else {
      const demand = new Map<string, number>();
      for (const o of orders) for (const l of o.lines) if (stock.has(l.sku)) demand.set(l.sku, (demand.get(l.sku) ?? 0) + l.qty);
      due = [...demand].filter(([sku, d]) => stock.get(sku)! < d + safety_units).sort((a, b) => b[1] - stock.get(b[0])! - (a[1] - stock.get(a[0])!)).map(([s]) => s);
    }
    for (const sku of due.slice(0, moves_per_wave)) {
      stock.set(sku, day.binCap.get(sku)!);
      moves++;
    }
    for (const o of orders) {
      for (const l of o.lines) {
        if (!stock.has(l.sku)) continue;
        asrsLines++;
        const q = stock.get(l.sku)!;
        if (q >= l.qty) stock.set(l.sku, q - l.qty);
        else if (!shortages.has(o.id)) shortages.set(o.id, { lineNo: l.lineNo, sku: l.sku, binQty: q, needed: l.qty });
      }
    }
  }
  return { shortages, moves, asrsLines };
}
