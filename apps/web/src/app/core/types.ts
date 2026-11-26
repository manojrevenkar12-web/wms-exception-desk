export interface Exception {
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
  suggestedAction: string | null;
  automatic: boolean;
  owner: string;
  makesCutoffIfFixedNow: boolean;
  evidence: string[];
}

export interface OrderDetail extends Exception {
  events: { at: string; type: string; data: Record<string, string | number> }[];
  diagnosis: { candidates: string[]; confidence: number };
  fixLabel: string | null;
  state: { lines: { lineNo: number; sku: string; qty: number; asrs: boolean; hazmat: boolean; weightKnown: boolean }[]; hold: string | null; port: number | null };
}

export interface Summary {
  now: string;
  stuck: number;
  moving: number;
  waitingForPerson: number;
  atRisk: number;
  automaticReady: number;
  byCause: Record<string, number>;
}

export interface FixResult {
  orderId: string;
  action: string;
  effective: boolean;
  status: string;
  readyAt: string | null;
  makesCutoff: boolean;
  message: string;
}

export interface Stat {
  mean: number;
  sd: number;
}

export interface DesignResult {
  [metric: string]: Stat | Record<string, { incidents: number; missed: number }>;
  by_cause: Record<string, { incidents: number; missed: number }>;
}

export interface Results {
  split: "dev" | "heldout";
  meta: { seeds: number[]; code_hash: string; config_hash: string };
  designs: { name: string; label: string }[];
  summary: Record<string, DesignResult>;
  dev: { platform: DesignResult } | null;
}

export type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "empty" } | { status: "ready"; data: T };
