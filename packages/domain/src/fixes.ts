/**
 * The fix catalog. Each cause has one fix. Fixes that move goods, money or master data need a
 * named person; only reversible, low-risk fixes may run automatically.
 */
import type { Cause } from "./world";

export const ACTIONS = [
  "release_now",
  "release_hold",
  "emergency_replenish",
  "cycle_count",
  "reassign_port",
  "fix_master_data",
  "change_service",
  "retry_label",
] as const;
export type Action = (typeof ACTIONS)[number];

export interface FixRule {
  action: Action;
  /** may run without a person, if the diagnosis passes the confidence gate */
  automatic: boolean;
  /** who has to do or approve it when it is not automatic */
  owner: "customer service" | "finance" | "warehouse" | "master data";
  label: string;
}

export const FIX: Record<Cause, FixRule> = {
  wave_not_released: { action: "release_now", automatic: true, owner: "customer service", label: "Release the order into the next pick run" },
  credit_hold: { action: "release_hold", automatic: false, owner: "finance", label: "Ask finance to release the credit hold" },
  stock_short_asrs: { action: "emergency_replenish", automatic: true, owner: "warehouse", label: "Emergency replenishment of the AutoStore bin" },
  inventory_mismatch: { action: "cycle_count", automatic: false, owner: "warehouse", label: "Cycle-count the bin and reallocate the line" },
  port_down: { action: "reassign_port", automatic: true, owner: "warehouse", label: "Move the pick task to a working port" },
  missing_master_data: { action: "fix_master_data", automatic: false, owner: "master data", label: "Enter the missing weight, then reprint the label" },
  hazmat_service: { action: "change_service", automatic: false, owner: "customer service", label: "Book a carrier service that may carry the hazmat item" },
  carrier_label_error: { action: "retry_label", automatic: true, owner: "customer service", label: "Retry the carrier label" },
};

export function fixes(action: Action, cause: Cause): boolean {
  return FIX[cause].action === action;
}

export function ruleFor(action: Action): FixRule {
  return Object.values(FIX).find((r) => r.action === action)!;
}
