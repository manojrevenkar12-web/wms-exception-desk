import type { Exception, OrderDetail, Results, Summary } from "../core/types";

export const summary: Summary = { now: "15:10", stuck: 2, moving: 0, waitingForPerson: 0, atRisk: 1, automaticReady: 1, byCause: { carrier_label_error: 1, missing_master_data: 1 } };

export const label: Exception = {
  orderId: "O7-0-00151",
  carrier: "DPD",
  cutoff: "16:00",
  minutesToCutoff: 50,
  stuckSince: "08:36",
  minutesStuck: 394,
  stage: "packed",
  status: "stuck",
  cause: "carrier_label_error",
  confidence: 0.95,
  suggestedAction: "retry_label",
  automatic: true,
  owner: "customer service",
  makesCutoffIfFixedNow: true,
  evidence: ["08:37 LABEL_FAILED E_CARRIER_5XX (DPD)"],
};

export const weight: Exception = {
  ...label,
  orderId: "O7-0-00001",
  minutesToCutoff: 140,
  cause: "missing_master_data",
  suggestedAction: "fix_master_data",
  automatic: false,
  owner: "master data",
  evidence: ["10:06 LABEL_FAILED E_WEIGHT_MISSING (DPD)"],
};

export function detail(x: Exception): OrderDetail {
  return {
    ...x,
    events: [
      { at: "07:50", type: "ORDER_CREATED", data: { carrier: x.carrier } },
      { at: "08:37", type: "LABEL_FAILED", data: { code: "E_WEIGHT_MISSING" } },
    ],
    diagnosis: { candidates: [x.cause!], confidence: x.confidence },
    fixLabel: "Enter the missing weight, then reprint the label",
    state: { lines: [], hold: null, port: null },
  };
}

const s = (mean: number) => ({ mean, sd: mean / 10 });
const design = (missed: number, hours: number) => ({
  missed_per_1k: s(missed),
  incidents_per_1k: s(70),
  minutes_unnoticed: s(15),
  support_hours_per_1k: s(hours),
  automatic_share: s(0.4),
  wrong_actions_per_1k: s(0.3),
  held_released: s(0),
  stockout_lines_per_1k: s(3),
  refill_moves_per_1k: s(30),
  by_cause: { carrier_label_error: { incidents: 80, missed: 4 } },
});

export const results: Results = {
  split: "dev",
  meta: { seeds: [1, 2], code_hash: "abc", config_hash: "def" },
  designs: [
    { name: "today", label: "Today" },
    { name: "today_wave_refill", label: "Today, wave refill" },
    { name: "platform", label: "Platform" },
  ],
  summary: { today: design(25, 17), today_wave_refill: design(24, 17), platform: design(4, 2) },
  dev: null,
};
