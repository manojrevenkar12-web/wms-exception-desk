/**
 * The designs being compared, and the simulation of how each one finds and fixes stuck orders.
 * Every design sees the same day; the only differences are the ones listed in DESIGNS.
 */
import { buildCases, orderState, type Case } from "./cases";
import type { Config } from "./config";
import { diagnose, type Diagnosis, type DiagnosisMode } from "./diagnosis";
import { FIX, fixes, type Action } from "./fixes";
import { replenish, type ReplenPolicy } from "./replenishment";
import { unit } from "./rng";
import { toMin } from "./time";
import { CAUSES, generateDay, remaining, type Cause, type Day } from "./world";

export interface Design {
  name: string;
  label: string;
  detection: "backlog" | "desk";
  autofix: boolean;
  gate: boolean;
  mode: DiagnosisMode;
  replen: ReplenPolicy;
}

export const DESIGNS: Design[] = [
  { name: "today", label: "Today: backlog reports, people read the logs, min/max refill", detection: "backlog", autofix: false, gate: true, mode: "state_and_log", replen: "minmax" },
  { name: "today_wave_refill", label: "Today, with wave-aware refill only", detection: "backlog", autofix: false, gate: true, mode: "state_and_log", replen: "wave_aware" },
  { name: "desk_assist", label: "Desk finds and explains; a person applies every fix", detection: "desk", autofix: false, gate: true, mode: "state_and_log", replen: "minmax" },
  { name: "desk_autofix", label: "Desk + safe fixes run automatically", detection: "desk", autofix: true, gate: true, mode: "state_and_log", replen: "minmax" },
  { name: "platform", label: "Desk + safe auto-fixes + wave-aware refill", detection: "desk", autofix: true, gate: true, mode: "state_and_log", replen: "wave_aware" },
  { name: "no_gate", label: "Ablation: auto-fix without the confidence gate", detection: "desk", autofix: true, gate: false, mode: "state_and_log", replen: "wave_aware" },
  { name: "log_only", label: "Ablation: diagnosis from the event log only, no order-state check", detection: "desk", autofix: true, gate: true, mode: "log_only", replen: "wave_aware" },
];

export interface Outcome {
  orderId: string;
  cause: Cause;
  start: number;
  detected: number | null;
  resolved: number | null;
  ready: number | null;
  missed: boolean;
  automatic: boolean;
  diagnosisRight: boolean | null;
  wrongActions: number;
  heldReleased: boolean;
}

export interface DayResult {
  orders: number;
  asrsLines: number;
  moves: number;
  stockoutLines: number;
  supportMinutes: number;
  outcomes: Outcome[];
}

interface Task {
  c: Case;
  ready: number;
  minutes: number;
  /** what the person will do: follow the diagnosis, or investigate */
  kind: "review" | "investigate";
  attempt: number;
  diag: Diagnosis | null;
}

function scanTime(t: number, dayStart: number, every: number): number {
  return dayStart + Math.ceil((t - dayStart) / every) * every;
}

export function runDay(day: Day, design: Design, cfg: Config): DayResult {
  const desk = cfg.desk;
  const A = cfg.lab.assumptions;
  const dayStart = toMin(cfg.warehouse.day_start);
  const replen = replenish(day, design.replen, cfg);
  const cases = buildCases(day, replen, cfg);
  const outcomes = new Map<string, Outcome>();
  const tasks: Task[] = [];
  let supportMinutes = 0;

  const resolve = (o: Outcome, c: Case, at: number) => {
    const end = c.incident!.naturalEnd !== null ? Math.min(at, c.incident!.naturalEnd) : at;
    if (o.resolved === null || end < o.resolved) o.resolved = end;
  };
  const applyFix = (o: Outcome, c: Case, action: Action, at: number) => {
    const truth = c.incident!.cause;
    if (fixes(action, truth)) {
      resolve(o, c, at + (desk.action_minutes[action] ?? 0));
      return true;
    }
    o.wrongActions++;
    if (action === "release_now" && truth === "credit_hold") {
      // releasing a credit-held order ships goods the customer may not pay for
      o.heldReleased = true;
      resolve(o, c, at);
      return true;
    }
    return false;
  };

  for (const c of cases) {
    const inc = c.incident;
    if (!inc) continue;
    const o: Outcome = { orderId: c.order.id, cause: inc.cause, start: inc.start, detected: null, resolved: null, ready: null, missed: false, automatic: false, diagnosisRight: null, wrongActions: 0, heldReleased: false };
    outcomes.set(c.order.id, o);
    if (inc.naturalEnd !== null) o.resolved = inc.naturalEnd;
    const visible = inc.start + desk.stage_sla_minutes[inc.stage];
    const detected =
      design.detection === "desk"
        ? scanTime(visible, dayStart, desk.scan_every_minutes)
        : (desk.backlog_reports.map(toMin).find((r) => r >= visible) ?? null);
    if (detected === null || (inc.naturalEnd !== null && inc.naturalEnd <= detected)) continue;
    o.detected = detected;

    if (design.detection === "desk") {
      const state = orderState(c, day, replen.shortages, cfg.warehouse.carriers);
      const d = diagnose(state, c.events, design.mode);
      o.diagnosisRight = d.cause === inc.cause;
      const confident = d.confidence >= cfg.desk.confidence_gate;
      if (design.autofix && d.cause && d.action && FIX[d.cause].automatic && (confident || !design.gate)) {
        o.automatic = true;
        if (applyFix(o, c, d.action, detected)) continue;
        tasks.push({ c, ready: detected + desk.minutes.retry_after_wrong_fix, minutes: desk.minutes.manual_investigation, kind: "investigate", attempt: 1, diag: null });
        continue;
      }
      tasks.push(confident ? { c, ready: detected, minutes: desk.minutes.review_with_evidence, kind: "review", attempt: 0, diag: d } : { c, ready: detected, minutes: desk.minutes.manual_investigation, kind: "investigate", attempt: 0, diag: null });
    } else {
      tasks.push({ c, ready: detected, minutes: desk.minutes.manual_investigation, kind: "investigate", attempt: 0, diag: null });
    }
  }

  // People work the queue: the desk by earliest cutoff, today first come first served.
  const free = Array.from({ length: desk.support_staff }, () => dayStart);
  const pending = [...tasks];
  while (pending.length) {
    free.sort((a, b) => a - b);
    const t = Math.max(free[0], Math.min(...pending.map((x) => x.ready)));
    const ready = pending.filter((x) => x.ready <= t);
    ready.sort((a, b) => (design.detection === "desk" ? a.c.order.cutoff - b.c.order.cutoff || a.ready - b.ready : a.ready - b.ready));
    const task = ready[0];
    pending.splice(pending.indexOf(task), 1);
    const o = outcomes.get(task.c.order.id)!;
    if (o.resolved !== null && o.resolved <= t) continue; // moved again on its own before anyone got to it
    free[0] = t + task.minutes;
    supportMinutes += task.minutes;
    const done = t + task.minutes;
    const truth = task.c.incident!.cause;
    let action: Action;
    if (task.kind === "review" && task.diag?.action) action = task.diag.action;
    else {
      const right = unit(day.seed, day.day, task.c.order.id, "manual", task.attempt) < A.manual_accuracy;
      // a person sees a hold on the order header, so a wrong guess never releases a held order
      const wrong = CAUSES.filter((x) => x !== truth && x !== "credit_hold" && !(truth === "credit_hold" && x === "wave_not_released"));
      const wrongCause = wrong[Math.floor(unit(day.seed, day.day, task.c.order.id, "wrong", task.attempt) * wrong.length)];
      action = FIX[right ? truth : wrongCause].action;
    }
    if (truth === "credit_hold" && action === "release_hold") {
      // finance decides; a hold that stays is the right outcome, not a failure of the desk
      if (unit(day.seed, day.day, task.c.order.id, "finance") < A.finance_releases_hold) resolve(o, task.c, done + 30);
      continue;
    }
    if (!applyFix(o, task.c, action, done) && task.attempt < 3) {
      pending.push({ c: task.c, ready: done + desk.minutes.retry_after_wrong_fix, minutes: desk.minutes.manual_investigation, kind: "investigate", attempt: task.attempt + 1, diag: null });
    }
  }

  const result: Outcome[] = [];
  for (const c of cases) {
    const o = outcomes.get(c.order.id);
    if (!o) continue;
    if (o.resolved !== null) o.ready = o.resolved + remaining(c.incident!.stage, c.order, day.skus, cfg.warehouse);
    o.missed = c.feasible && c.incident!.cause !== "credit_hold" && (o.ready === null || o.ready > c.order.cutoff);
    result.push(o);
  }
  return { orders: day.orders.length, asrsLines: replen.asrsLines, moves: replen.moves, stockoutLines: replen.shortages.size, supportMinutes, outcomes: result };
}

export interface SeedMetrics {
  [k: string]: number | Record<string, { incidents: number; missed: number }>;
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function runSeed(seed: number, cfg: Config, designs: Design[] = DESIGNS): Record<string, SeedMetrics> {
  const days = Array.from({ length: cfg.lab.days_per_seed }, (_, d) => generateDay(seed, d, cfg));
  const out: Record<string, SeedMetrics> = {};
  for (const design of designs) {
    const rs = days.map((d) => runDay(d, design, cfg));
    const orders = rs.reduce((a, r) => a + r.orders, 0);
    const lines = rs.reduce((a, r) => a + r.asrsLines, 0);
    const all = rs.flatMap((r) => r.outcomes);
    const counted = all.filter((o) => o.cause !== "credit_hold");
    const diagnosed = all.filter((o) => o.diagnosisRight !== null);
    const byCause: Record<string, { incidents: number; missed: number }> = {};
    for (const cause of CAUSES) {
      const xs = all.filter((o) => o.cause === cause);
      byCause[cause] = { incidents: xs.length, missed: xs.filter((o) => o.missed).length };
    }
    const per1k = (n: number) => (1000 * n) / orders;
    out[design.name] = {
      orders,
      incidents_per_1k: per1k(all.length),
      missed_per_1k: per1k(counted.filter((o) => o.missed).length),
      minutes_unnoticed: median(all.map((o) => (o.detected ?? (o.resolved ?? 24 * 60)) - o.start)),
      support_hours_per_1k: per1k(rs.reduce((a, r) => a + r.supportMinutes, 0) / 60),
      diagnosis_accuracy: diagnosed.length ? diagnosed.filter((o) => o.diagnosisRight).length / diagnosed.length : 0,
      automatic_share: all.length ? all.filter((o) => o.automatic).length / all.length : 0,
      wrong_actions_per_1k: per1k(all.reduce((a, o) => a + o.wrongActions, 0)),
      held_released: all.filter((o) => o.heldReleased).length,
      stockout_lines_per_1k: (1000 * rs.reduce((a, r) => a + r.stockoutLines, 0)) / lines,
      refill_moves_per_1k: (1000 * rs.reduce((a, r) => a + r.moves, 0)) / lines,
      by_cause: byCause,
    };
  }
  return out;
}
