/**
 * The live desk the API serves: one simulated day frozen at "now", with the orders that are
 * stuck at that moment. People can apply fixes; the simulation answers whether the order moves.
 */
import { buildCases, orderState, type Case, type LogEvent, type OrderState } from "./cases";
import type { Config } from "./config";
import { diagnose, type Diagnosis } from "./diagnosis";
import { ACTIONS, FIX, fixes, ruleFor, type Action } from "./fixes";
import { replenish, type ReplenResult } from "./replenishment";
import { toHhmm, toMin } from "./time";
import { generateDay, remaining, type Day } from "./world";

export interface ExceptionView {
  orderId: string;
  carrier: string;
  cutoff: string;
  minutesToCutoff: number;
  stuckSince: string;
  minutesStuck: number;
  stage: string;
  status: "stuck" | "moving" | "waiting_for_person";
  cause: string | null;
  confidence: number;
  suggestedAction: Action | null;
  automatic: boolean;
  owner: string;
  /** if fixed now, will it still make the carrier cutoff? */
  makesCutoffIfFixedNow: boolean;
  evidence: string[];
}

export interface OrderDetail extends ExceptionView {
  state: OrderState;
  events: (LogEvent & { at: string })[];
  diagnosis: Diagnosis;
  fixLabel: string | null;
}

export class FixRejected extends Error {
  constructor(
    message: string,
    readonly code: "unknown_action" | "needs_person" | "not_stuck" | "unknown_order" | "blocked_by_hold",
  ) {
    super(message);
  }
}

export interface FixResult {
  orderId: string;
  action: Action;
  effective: boolean;
  status: ExceptionView["status"];
  readyAt: string | null;
  makesCutoff: boolean;
  message: string;
}

interface Entry {
  c: Case;
  state: OrderState;
  events: LogEvent[];
  diag: Diagnosis;
  fixedAt: number | null;
  waiting: boolean;
}

export class LiveDesk {
  readonly now: number;
  private readonly day: Day;
  private readonly replen: ReplenResult;
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly cfg: Config,
    seed = cfg.lab.live.seed,
    dayNo = cfg.lab.live.day,
    now = cfg.lab.live.now,
  ) {
    this.now = toMin(now);
    this.day = generateDay(seed, dayNo, cfg);
    this.replen = replenish(this.day, "wave_aware", cfg);
    for (const c of buildCases(this.day, this.replen, cfg)) {
      const inc = c.incident;
      if (!inc) continue;
      const visible = inc.start + cfg.desk.stage_sla_minutes[inc.stage];
      if (visible > this.now) continue;
      if (inc.naturalEnd !== null && inc.naturalEnd <= this.now) continue;
      if (c.order.cutoff < this.now) continue; // already gone for today
      const state = orderState(c, this.day, this.replen.shortages, cfg.warehouse.carriers);
      const events = c.events.filter((e) => e.t <= this.now);
      this.entries.set(c.order.id, { c, state, events, diag: diagnose(state, events), fixedAt: null, waiting: false });
    }
  }

  get clock(): string {
    return toHhmm(this.now);
  }

  private view(e: Entry): ExceptionView {
    const o = e.c.order;
    const inc = e.c.incident!;
    const d = e.diag;
    const action = d.action;
    const rule = d.cause ? FIX[d.cause] : null;
    const readyIfFixed = this.now + (action ? (this.cfg.desk.action_minutes[action] ?? 0) : 0) + remaining(inc.stage, o, this.day.skus, this.cfg.warehouse);
    return {
      orderId: o.id,
      carrier: o.carrier,
      cutoff: toHhmm(o.cutoff),
      minutesToCutoff: o.cutoff - this.now,
      stuckSince: toHhmm(inc.start),
      minutesStuck: this.now - inc.start,
      stage: d.stage,
      status: e.fixedAt !== null ? "moving" : e.waiting ? "waiting_for_person" : "stuck",
      cause: d.cause,
      confidence: d.confidence,
      suggestedAction: action,
      automatic: !!rule?.automatic && d.confidence >= this.cfg.desk.confidence_gate,
      owner: rule?.owner ?? "customer service",
      makesCutoffIfFixedNow: readyIfFixed <= o.cutoff,
      evidence: d.evidence,
    };
  }

  exceptions(filter: { cause?: string; status?: string } = {}): ExceptionView[] {
    return [...this.entries.values()]
      .map((e) => this.view(e))
      .filter((v) => (!filter.cause || v.cause === filter.cause) && (!filter.status || v.status === filter.status))
      .sort((a, b) => a.minutesToCutoff - b.minutesToCutoff || a.orderId.localeCompare(b.orderId));
  }

  order(id: string): OrderDetail | null {
    const e = this.entries.get(id);
    if (!e) return null;
    return {
      ...this.view(e),
      state: e.state,
      events: e.events.map((x) => ({ ...x, at: toHhmm(x.t) })),
      diagnosis: e.diag,
      fixLabel: e.diag.cause ? FIX[e.diag.cause].label : null,
    };
  }

  summary() {
    const xs = this.exceptions();
    const byCause: Record<string, number> = {};
    for (const x of xs) byCause[x.cause ?? "unclear"] = (byCause[x.cause ?? "unclear"] ?? 0) + 1;
    return {
      now: this.clock,
      stuck: xs.filter((x) => x.status === "stuck").length,
      moving: xs.filter((x) => x.status === "moving").length,
      waitingForPerson: xs.filter((x) => x.status === "waiting_for_person").length,
      atRisk: xs.filter((x) => x.status === "stuck" && !x.makesCutoffIfFixedNow).length,
      automaticReady: xs.filter((x) => x.status === "stuck" && x.automatic).length,
      byCause,
    };
  }

  /** Apply a fix. Fixes that are not automatic need the name of the person who did or approved them. */
  applyFix(id: string, action: string, confirmedBy?: string): FixResult {
    const e = this.entries.get(id);
    if (!e) throw new FixRejected(`No stuck order ${id} at ${this.clock}`, "unknown_order");
    if (!(ACTIONS as readonly string[]).includes(action)) throw new FixRejected(`Unknown action ${action}`, "unknown_action");
    const a = action as Action;
    if (e.fixedAt !== null) throw new FixRejected(`${id} is already moving`, "not_stuck");
    const rule = ruleFor(a);
    if (!rule.automatic && !confirmedBy?.trim()) throw new FixRejected(`${a} needs a named person (${rule.owner}) to do or approve it`, "needs_person");
    if (a === "release_now" && e.state.hold) throw new FixRejected(`${id} has a ${e.state.hold} hold on the order header; only finance can release it`, "blocked_by_hold");
    const inc = e.c.incident!;
    const o = e.c.order;
    const by = confirmedBy?.trim() || "desk";
    if (a === "release_hold") {
      e.waiting = true;
      e.events.push({ t: this.now, type: "FIX_REQUESTED", data: { action: a, by } });
      return { orderId: id, action: a, effective: false, status: "waiting_for_person", readyAt: null, makesCutoff: false, message: "Sent to finance; the order stays on hold until they release it" };
    }
    if (fixes(a, inc.cause)) {
      e.fixedAt = this.now;
      e.waiting = false;
      const ready = this.now + (this.cfg.desk.action_minutes[a] ?? 0) + remaining(inc.stage, o, this.day.skus, this.cfg.warehouse);
      e.events.push({ t: this.now, type: "FIX_APPLIED", data: { action: a, by } });
      return { orderId: id, action: a, effective: true, status: "moving", readyAt: toHhmm(ready), makesCutoff: ready <= o.cutoff, message: `Order moving again; ready to load at ${toHhmm(ready)}` };
    }
    e.events.push({ t: this.now, type: "FIX_INEFFECTIVE", data: { action: a, by } });
    return { orderId: id, action: a, effective: false, status: "stuck", readyAt: null, makesCutoff: false, message: "The order did not move: that fix does not address what is blocking it" };
  }
}
