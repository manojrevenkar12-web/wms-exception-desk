/**
 * Diagnosis: from the WMS order state and the event log to a cause, a confidence and the evidence.
 * Rules, not a model: every conclusion names the fact it rests on, and a missing fact lowers the
 * confidence instead of being guessed away.
 */
import type { LogEvent, OrderState } from "./cases";
import { FIX, type Action } from "./fixes";
import { toHhmm } from "./time";
import type { Cause, Stage } from "./world";

export type DiagnosisMode = "state_and_log" | "log_only";

export interface Diagnosis {
  stage: Stage;
  cause: Cause | null;
  confidence: number;
  evidence: string[];
  candidates: Cause[];
  action: Action | null;
}

function stageFromLog(events: LogEvent[]): Stage {
  const has = (t: string) => events.some((e) => e.type === t);
  if (!has("WAVE_RELEASED")) return "created";
  if (!has("ALLOCATED")) return "released";
  if (!has("PICK_DONE")) return "picking";
  return "packed";
}

const STAGE_BY_STATUS: Record<string, Stage> = { CREATED: "created", RELEASED: "released", PICKING: "picking", PACKED: "packed" };

export function diagnose(state: OrderState, events: LogEvent[], mode: DiagnosisMode = "state_and_log"): Diagnosis {
  const useState = mode === "state_and_log";
  const stage = useState ? (STAGE_BY_STATUS[state.status] ?? stageFromLog(events)) : stageFromLog(events);
  const ev = (t: string) => events.filter((e) => e.type === t);
  const done = (cause: Cause | null, confidence: number, evidence: string[], candidates: Cause[] = cause ? [cause] : []): Diagnosis => ({
    stage,
    cause,
    confidence,
    evidence,
    candidates,
    action: cause ? FIX[cause].action : null,
  });

  if (stage === "created") {
    if (useState && state.hold) return done("credit_hold", 0.99, [`Order header: hold = ${state.hold}`]);
    const hold = ev("HOLD_SET")[0];
    if (hold) return done("credit_hold", 0.95, [`${toHhmm(hold.t)} HOLD_SET ${hold.data.kind}`]);
    return done("wave_not_released", 0.9, [`No WAVE_RELEASED although its wave was ${toHhmm(state.wave)}`, useState ? "Order header: no hold" : "No HOLD_SET in the log"]);
  }

  if (stage === "released") {
    const fail = ev("ALLOCATION_FAILED")[0];
    if (fail) return done("stock_short_asrs", 0.95, [`${toHhmm(fail.t)} ALLOCATION_FAILED line ${fail.data.line}: ${fail.data.reason}, bin holds ${fail.data.binQty}`]);
    if (useState) {
      const l = state.lines.find((x) => x.binQty !== null && x.binQty < x.qty);
      if (l) return done("stock_short_asrs", 0.9, [`Line ${l.lineNo} ${l.sku}: bin shows ${l.binQty}, order needs ${l.qty}`]);
    }
    return done(null, 0.3, ["Released but not allocated; no allocation error in the log"], ["stock_short_asrs"]);
  }

  if (stage === "picking") {
    const task = ev("PICK_TASK")[0];
    const port = useState ? state.port : task && "port" in task.data ? Number(task.data.port) : null;
    const down = ev("PORT_DOWN").find((e) => Number(e.data.port) === port);
    if (down) return done("port_down", 0.95, [`Pick task on port ${port}`, `${toHhmm(down.t)} PORT_DOWN port ${port}`]);
    const resolved = new Set(ev("REALLOCATED").map((e) => String(e.data.line)));
    const short = ev("SHORT_PICK").find((e) => !resolved.has(String(e.data.line)));
    if (short) return done("inventory_mismatch", 0.9, [`${toHhmm(short.t)} SHORT_PICK line ${short.data.line}: expected ${short.data.expected}, found ${short.data.found}`]);
    return done("port_down", 0.5, [`Pick task${port ? ` on port ${port}` : ""} open, no pick confirmation`, "No PORT_DOWN or SHORT_PICK in the log"], ["port_down", "inventory_mismatch"]);
  }

  const fail = ev("LABEL_FAILED").at(-1);
  if (fail) {
    const cause = ({ E_WEIGHT_MISSING: "missing_master_data", E_SERVICE_NOT_ALLOWED: "hazmat_service", E_CARRIER_5XX: "carrier_label_error" } as Record<string, Cause>)[String(fail.data.code)];
    return done(cause ?? null, cause ? 0.95 : 0.3, [`${toHhmm(fail.t)} LABEL_FAILED ${fail.data.code} (${fail.data.carrier})`]);
  }
  if (useState) {
    const noWeight = state.lines.find((l) => !l.weightKnown);
    if (noWeight) return done("missing_master_data", 0.9, [`Line ${noWeight.lineNo} ${noWeight.sku}: no weight in item master`]);
    const hz = state.lines.find((l) => l.hazmat);
    if (hz && !state.carrierHazmat) return done("hazmat_service", 0.9, [`Line ${hz.lineNo} ${hz.sku} is hazmat; ${state.carrier} service does not carry hazmat`]);
    return done("carrier_label_error", 0.7, ["Packed, no label; master data and service check out", "No LABEL_FAILED in the log"], ["carrier_label_error"]);
  }
  return done("carrier_label_error", 0.5, ["Packed, no label", "No LABEL_FAILED in the log"], ["carrier_label_error", "missing_master_data", "hazmat_service"]);
}
