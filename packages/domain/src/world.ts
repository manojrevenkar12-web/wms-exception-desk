/**
 * The simulated warehouse day. It knows the truth: which orders get stuck, where and why.
 * The desk never sees the truth; it sees the order state in the WMS and an event log with gaps.
 */
import type { Config, WarehouseConfig } from "./config";
import { intBetween, unit } from "./rng";
import { toMin } from "./time";

export const CAUSES = [
  "wave_not_released",
  "credit_hold",
  "stock_short_asrs",
  "inventory_mismatch",
  "port_down",
  "missing_master_data",
  "hazmat_service",
  "carrier_label_error",
] as const;
export type Cause = (typeof CAUSES)[number];

export type Stage = "created" | "released" | "picking" | "packed";
export const STAGE_OF: Record<Cause, Stage> = {
  wave_not_released: "created",
  credit_hold: "created",
  stock_short_asrs: "released",
  inventory_mismatch: "picking",
  port_down: "picking",
  missing_master_data: "packed",
  hazmat_service: "packed",
  carrier_label_error: "packed",
};
export const STATUS_OF: Record<Stage, OrderStatus> = { created: "CREATED", released: "RELEASED", picking: "PICKING", packed: "PACKED" };
export type OrderStatus = "CREATED" | "RELEASED" | "PICKING" | "PACKED" | "SHIPPED";

export interface Sku {
  id: string;
  asrs: boolean;
  hazmat: boolean;
  weightKnown: boolean;
}

export interface Line {
  lineNo: number;
  sku: string;
  qty: number;
}

export interface Order {
  id: string;
  day: number;
  arrival: number;
  carrier: string;
  cutoff: number;
  wave: number;
  port: number | null;
  lines: Line[];
  hold: "CREDIT" | null;
}

export interface Outage {
  port: number;
  start: number;
  end: number;
}

/** Faults planted before replenishment runs; stock shortages come from the replenishment policy. */
export interface Planted {
  cause: Exclude<Cause, "stock_short_asrs" | "port_down">;
  lineNo?: number;
}

export interface Day {
  seed: number;
  day: number;
  skus: Map<string, Sku>;
  orders: Order[];
  outages: Outage[];
  planted: Map<string, Planted>;
  initialStock: Map<string, number>;
  /** units an AutoStore SKU's bins hold: fast movers get more bins */
  binCap: Map<string, number>;
}

export interface Nominal {
  pickStart: number;
  labelStart: number;
  ready: number;
}

export function nominal(order: Order, skus: Map<string, Sku>, w: WarehouseConfig): Nominal {
  const p = w.processing_minutes;
  const manual = order.lines.some((l) => !skus.get(l.sku)!.asrs);
  const pick = manual ? p.pick_manual : p.pick_asrs;
  const pickStart = order.wave + p.allocate;
  const labelStart = pickStart + pick + p.pack;
  return { pickStart, labelStart, ready: labelStart + p.label + p.load };
}

/** Minutes of processing left once an order stuck in `stage` moves again. */
export function remaining(stage: Stage, order: Order, skus: Map<string, Sku>, w: WarehouseConfig): number {
  const n = nominal(order, skus, w);
  if (stage === "created" || stage === "released") return n.ready - order.wave;
  if (stage === "picking") return n.ready - n.pickStart;
  return n.ready - n.labelStart;
}

function zipfTable(n: number, s: number): number[] {
  const w = Array.from({ length: n }, (_, i) => 1 / Math.pow(i + 1, s));
  const total = w.reduce((a, b) => a + b, 0);
  let acc = 0;
  return w.map((x) => (acc += x / total));
}

function pickIndex(cum: number[], u: number): number {
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < u) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function generateDay(seed: number, day: number, cfg: Config): Day {
  const w = cfg.warehouse;
  const rates = cfg.lab.assumptions.fault_rates;
  const skus = new Map<string, Sku>();
  const skuIds: string[] = [];
  for (let i = 0; i < w.skus; i++) {
    const id = `SKU-${String(i + 1).padStart(4, "0")}`;
    skuIds.push(id);
    skus.set(id, {
      id,
      asrs: unit(seed, "sku-asrs", i) < w.asrs_share,
      hazmat: unit(seed, "sku-hazmat", i) < w.hazmat_sku_share,
      weightKnown: true,
    });
  }
  const hazmatSkus = skuIds.filter((s) => skus.get(s)!.hazmat);
  const cum = zipfTable(w.skus, 0.9);
  const waves = w.waves.map(toMin).sort((a, b) => a - b);
  const from = toMin(w.order_window.from);
  const to = toMin(w.order_window.to);
  const shares = w.carriers.map((c) => c.share);
  const totalShare = shares.reduce((a, b) => a + b, 0);

  const orders: Order[] = [];
  const planted = new Map<string, Planted>();
  for (let i = 0; i < w.orders_per_day; i++) {
    const id = `O${seed}-${day}-${String(i + 1).padStart(5, "0")}`;
    const arrival = from + Math.floor(unit(seed, day, i, "arrival") * (to - from));
    let r = unit(seed, day, i, "carrier") * totalShare;
    let carrier = w.carriers[w.carriers.length - 1];
    for (const c of w.carriers) {
      r -= c.share;
      if (r < 0) {
        carrier = c;
        break;
      }
    }
    const wave = waves.find((t) => t >= arrival + 5) ?? waves[waves.length - 1];
    const nLines = intBetween(seed, w.lines_per_order.min, w.lines_per_order.max, day, i, "lines");
    const lines: Line[] = [];
    const used = new Set<string>();
    for (let l = 0; l < nLines; l++) {
      let sku = skuIds[pickIndex(cum, unit(seed, day, i, l, "sku"))];
      if (used.has(sku)) continue;
      // hazmat items only appear where the fault below plants them, so hazmat faults stay controlled
      if (skus.get(sku)!.hazmat) sku = skuIds[(skuIds.indexOf(sku) + 1) % skuIds.length];
      if (skus.get(sku)!.hazmat || used.has(sku)) continue;
      used.add(sku);
      lines.push({ lineNo: lines.length + 1, sku, qty: intBetween(seed, w.qty_per_line.min, w.qty_per_line.max, day, i, l, "qty") });
    }
    if (lines.length === 0) lines.push({ lineNo: 1, sku: skuIds[0], qty: 1 });
    const order: Order = { id, day, arrival, carrier: carrier.code, cutoff: toMin(carrier.cutoff), wave, port: null, lines, hold: null };

    // Planted faults: one draw per cause, the earliest stage wins.
    const draw = (name: string) => unit(seed, day, i, "fault", name);
    if (draw("credit_hold") < rates.credit_hold) {
      order.hold = "CREDIT";
      planted.set(id, { cause: "credit_hold" });
    } else if (draw("wave_not_released") < rates.wave_not_released) {
      planted.set(id, { cause: "wave_not_released" });
    } else {
      const mismatch = lines.find((l) => skus.get(l.sku)!.asrs && unit(seed, day, i, l.lineNo, "phantom") < rates.inventory_mismatch_per_line);
      if (mismatch) planted.set(id, { cause: "inventory_mismatch", lineNo: mismatch.lineNo });
      else if (draw("missing_master_data") < rates.missing_master_data) {
        // this order carries an item created without a weight
        const sku = `SKU-NW-${id}`;
        skus.set(sku, { id: sku, asrs: false, hazmat: false, weightKnown: false });
        lines.push({ lineNo: lines.length + 1, sku, qty: 1 });
        planted.set(id, { cause: "missing_master_data", lineNo: lines.length });
      } else if (draw("hazmat_service") < rates.hazmat_service && hazmatSkus.length > 0) {
        const sku = hazmatSkus[intBetween(seed, 0, hazmatSkus.length - 1, day, i, "hz-sku")];
        lines.push({ lineNo: lines.length + 1, sku, qty: 1 });
        order.carrier = w.carriers.find((c) => !c.hazmat)?.code ?? order.carrier;
        order.cutoff = toMin(w.carriers.find((c) => c.code === order.carrier)!.cutoff);
        planted.set(id, { cause: "hazmat_service", lineNo: lines.length });
      } else if (draw("carrier_label_error") < rates.carrier_label_error) {
        planted.set(id, { cause: "carrier_label_error" });
      }
    }
    if (lines.some((l) => skus.get(l.sku)!.asrs)) order.port = intBetween(seed, 1, w.ports, day, i, "port");
    orders.push(order);
  }

  const outages: Outage[] = [];
  for (let k = 0; k < w.port_outages_per_day; k++) {
    const start = toMin("07:00") + Math.floor(unit(seed, day, "outage", k, "start") * (toMin("15:30") - toMin("07:00")));
    const len = intBetween(seed, w.port_outage_minutes.min, w.port_outage_minutes.max, day, "outage", k, "len");
    outages.push({ port: intBetween(seed, 1, w.ports, day, "outage", k, "port"), start, end: start + len });
  }

  // Slotting: a SKU gets enough bins for about two waves of its expected demand.
  const avgLines = (w.lines_per_order.min + w.lines_per_order.max) / 2;
  const avgQty = (w.qty_per_line.min + w.qty_per_line.max) / 2;
  const unitsPerWave = (w.orders_per_day * avgLines * avgQty) / w.waves.length;
  const initialStock = new Map<string, number>();
  const binCap = new Map<string, number>();
  skuIds.forEach((id, i) => {
    if (!skus.get(id)!.asrs) return;
    const p = cum[i] - (i ? cum[i - 1] : 0);
    const cap = Math.max(w.bin_capacity, Math.ceil((2 * unitsPerWave * p) / w.bin_capacity) * w.bin_capacity);
    binCap.set(id, cap);
    initialStock.set(id, Math.round(cap * (0.3 + 0.7 * unit(seed, day, "stock", id))));
  });
  return { seed, day, skus, orders, outages, planted, initialStock, binCap };
}
