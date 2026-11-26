import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";

/** Repository root: two levels above this package. Overridable for tests and containers. */
export const ROOT = process.env.WMS_ROOT ?? resolve(__dirname, "..", "..", "..");

export interface Carrier {
  code: string;
  cutoff: string;
  share: number;
  hazmat: boolean;
}

export interface WarehouseConfig {
  day_start: string;
  order_window: { from: string; to: string };
  orders_per_day: number;
  lines_per_order: { min: number; max: number };
  qty_per_line: { min: number; max: number };
  skus: number;
  asrs_share: number;
  hazmat_sku_share: number;
  bin_capacity: number;
  ports: number;
  carriers: Carrier[];
  waves: string[];
  processing_minutes: { allocate: number; pick_asrs: number; pick_manual: number; pack: number; label: number; load: number };
  port_outages_per_day: number;
  port_outage_minutes: { min: number; max: number };
}

export interface DeskConfig {
  scan_every_minutes: number;
  stage_sla_minutes: Record<"created" | "released" | "picking" | "packed", number>;
  confidence_gate: number;
  support_staff: number;
  backlog_reports: string[];
  minutes: { review_with_evidence: number; manual_investigation: number; retry_after_wrong_fix: number };
  action_minutes: Record<string, number>;
}

export interface LabConfig {
  seeds: { dev: number[]; heldout: number[] };
  days_per_seed: number;
  live: { seed: number; day: number; now: string };
  assumptions: {
    fault_rates: {
      wave_not_released: number;
      credit_hold: number;
      missing_master_data: number;
      hazmat_service: number;
      carrier_label_error: number;
      inventory_mismatch_per_line: number;
    };
    log_gap_rate: number;
    decoy_rate: number;
    manual_accuracy: number;
    finance_releases_hold: number;
    replenishment: { min_fill: number; safety_units: number; moves_per_wave: number };
  };
}

export interface Config {
  warehouse: WarehouseConfig;
  desk: DeskConfig;
  lab: LabConfig;
}

export function readYaml<T>(name: string, root = ROOT): T {
  return parse(readFileSync(join(root, "config", name), "utf8")) as T;
}

export function loadConfig(root = ROOT): Config {
  return {
    warehouse: readYaml<WarehouseConfig>("warehouse.yaml", root),
    desk: readYaml<DeskConfig>("desk.yaml", root),
    lab: readYaml<LabConfig>("lab.yaml", root),
  };
}
