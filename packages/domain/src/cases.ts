/**
 * Turns a simulated day into cases: one per order, with the incident that blocks it (if any),
 * the WMS order state the desk can read, and the event log the desk can read.
 * The log has gaps and stale noise; the order state is reliable.
 */
import type { Config } from "./config";
import type { ReplenResult } from "./replenishment";
import { unit } from "./rng";
import { toHhmm } from "./time";
import { nominal, STAGE_OF, STATUS_OF, type Cause, type Day, type Order, type OrderStatus, type Sku, type Stage } from "./world";

export interface Incident {
  cause: Cause;
  stage: Stage;
  start: number;
  /** when the order would move again with nobody acting (port back up, scheduled refill), or null */
  naturalEnd: number | null;
  lineNo?: number;
  evidenceMissing: boolean;
}

export interface LogEvent {
  t: number;
  type: string;
  data: Record<string, string | number>;
}

/** What the WMS database shows for the order: reliable, but it does not say why. */
export interface OrderState {
  id: string;
  status: OrderStatus;
  carrier: string;
  carrierHazmat: boolean;
  cutoff: number;
  wave: number;
  hold: "CREDIT" | null;
  port: number | null;
  lines: { lineNo: number; sku: string; qty: number; asrs: boolean; hazmat: boolean; weightKnown: boolean; binQty: number | null }[];
}

export interface Case {
  order: Order;
  incident: Incident | null;
  feasible: boolean;
  events: LogEvent[];
}

/** Next wave strictly after t, or null. */
function nextWave(t: number, cfg: Config): number | null {
  const ws = cfg.warehouse.waves.map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)));
  return ws.filter((w) => w > t).sort((a, b) => a - b)[0] ?? null;
}

export function buildCases(day: Day, replen: ReplenResult, cfg: Config): Case[] {
  const gap = cfg.lab.assumptions.log_gap_rate;
  const decoy = cfg.lab.assumptions.decoy_rate;
  const out: Case[] = [];
  for (const order of day.orders) {
    const n = nominal(order, day.skus, cfg.warehouse);
    const feasible = n.ready <= order.cutoff;
    const p = day.planted.get(order.id);
    const short = replen.shortages.get(order.id);
    const outage = order.port === null ? undefined : day.outages.find((o) => o.port === order.port && n.pickStart >= o.start && n.pickStart < o.end);
    const missing = unit(day.seed, day.day, order.id, "log-gap") < gap;

    let incident: Incident | null = null;
    const make = (cause: Cause, start: number, naturalEnd: number | null, lineNo?: number): Incident => ({
      cause,
      stage: STAGE_OF[cause],
      start,
      naturalEnd,
      lineNo,
      evidenceMissing: missing && cause !== "wave_not_released",
    });
    if (p && STAGE_OF[p.cause] === "created") incident = make(p.cause, order.wave, null);
    else if (short) incident = make("stock_short_asrs", order.wave, nextWave(order.wave, cfg), short.lineNo); // refilled for the next wave
    else if (outage) incident = make("port_down", n.pickStart, outage.end);
    else if (p?.cause === "inventory_mismatch") incident = make(p.cause, n.pickStart, null, p.lineNo);
    else if (p) incident = make(p.cause, n.labelStart, null, p.lineNo);

    out.push({ order, incident, feasible, events: eventLog(order, incident, day, n, short?.binQty ?? 0, unit(day.seed, day.day, order.id, "decoy") < decoy, cfg).sort((a, b) => a.t - b.t) });
  }
  return out;
}

function eventLog(order: Order, inc: Incident | null, day: Day, n: ReturnType<typeof nominal>, binQty: number, withDecoy: boolean, cfg: Config): LogEvent[] {
  const p = cfg.warehouse.processing_minutes;
  const ev: LogEvent[] = [{ t: order.arrival, type: "ORDER_CREATED", data: { carrier: order.carrier } }];
  const key = (type: string) => inc?.evidenceMissing && type === keyEvent(inc.cause);
  const push = (e: LogEvent) => {
    if (!key(e.type)) ev.push(e);
  };
  if (order.hold) push({ t: order.arrival + 1, type: "HOLD_SET", data: { kind: order.hold } });
  if (inc?.stage === "created") return ev;
  ev.push({ t: order.wave, type: "WAVE_RELEASED", data: { wave: toHhmm(order.wave) } });
  if (inc?.cause === "stock_short_asrs") {
    const line = order.lines.find((l) => l.lineNo === inc.lineNo)!;
    push({ t: order.wave + p.allocate, type: "ALLOCATION_FAILED", data: { line: line.lineNo, sku: line.sku, reason: "NO_STOCK_IN_ASRS", binQty } });
    return ev;
  }
  ev.push({ t: order.wave + p.allocate, type: "ALLOCATED", data: { lines: order.lines.length } });
  ev.push({ t: n.pickStart, type: "PICK_TASK", data: order.port === null ? { zone: "MANUAL" } : { port: order.port } });
  if (inc?.stage === "picking") {
    if (inc.cause === "port_down") {
      const o = day.outages.find((x) => x.port === order.port && n.pickStart >= x.start && n.pickStart < x.end)!;
      push({ t: o.start, type: "PORT_DOWN", data: { port: o.port } });
    } else {
      const line = order.lines.find((l) => l.lineNo === inc.lineNo)!;
      push({ t: n.pickStart + 4, type: "SHORT_PICK", data: { line: line.lineNo, sku: line.sku, expected: line.qty, found: 0 } });
    }
    return ev;
  }
  if (withDecoy && order.lines.length > 0) {
    // an earlier, already resolved short pick: noise the desk must not act on
    const l = order.lines[0];
    ev.push({ t: n.pickStart + 3, type: "SHORT_PICK", data: { line: l.lineNo, sku: l.sku, expected: l.qty, found: 0 } });
    ev.push({ t: n.pickStart + 6, type: "REALLOCATED", data: { line: l.lineNo } });
  }
  const pickDone = n.labelStart - p.pack;
  ev.push({ t: pickDone, type: "PICK_DONE", data: {} });
  ev.push({ t: n.labelStart, type: "PACKED", data: {} });
  if (inc?.stage === "packed") {
    const code = { missing_master_data: "E_WEIGHT_MISSING", hazmat_service: "E_SERVICE_NOT_ALLOWED", carrier_label_error: "E_CARRIER_5XX" }[
      inc.cause as "missing_master_data" | "hazmat_service" | "carrier_label_error"
    ];
    push({ t: n.labelStart + 1, type: "LABEL_FAILED", data: { code, carrier: order.carrier } });
    return ev;
  }
  ev.push({ t: n.labelStart + p.label, type: "LABELLED", data: {} });
  return ev;
}

/** The one log event that states the cause; a log gap removes it. */
export function keyEvent(cause: Cause): string | null {
  return (
    {
      wave_not_released: null,
      credit_hold: "HOLD_SET",
      stock_short_asrs: "ALLOCATION_FAILED",
      inventory_mismatch: "SHORT_PICK",
      port_down: "PORT_DOWN",
      missing_master_data: "LABEL_FAILED",
      hazmat_service: "LABEL_FAILED",
      carrier_label_error: "LABEL_FAILED",
    } as const
  )[cause];
}

/** The order as the WMS shows it while the incident is open. */
export function orderState(c: Case, day: Day, shortages: ReplenResult["shortages"], carriers: Config["warehouse"]["carriers"]): OrderState {
  const o = c.order;
  const status: OrderStatus = c.incident ? STATUS_OF[c.incident.stage] : "SHIPPED";
  const short = shortages.get(o.id);
  return {
    id: o.id,
    status,
    carrier: o.carrier,
    carrierHazmat: carriers.find((x) => x.code === o.carrier)?.hazmat ?? true,
    cutoff: o.cutoff,
    wave: o.wave,
    hold: o.hold,
    port: o.port,
    lines: o.lines.map((l) => {
      const s: Sku = day.skus.get(l.sku)!;
      // the WMS shows what it believes is in the bin; a phantom-stock bin still looks full
      const binQty = !s.asrs ? null : short && short.lineNo === l.lineNo && c.incident?.cause === "stock_short_asrs" ? short.binQty : Math.max(l.qty, 10);
      return { lineNo: l.lineNo, sku: l.sku, qty: l.qty, asrs: s.asrs, hazmat: s.hazmat, weightKnown: s.weightKnown, binQty };
    }),
  };
}

export { nextWave };
