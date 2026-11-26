/** Values JavaScript needs; CSS uses the custom properties in styles.css. */
export const motion = {
  quick: 0.18,
  standard: 0.28,
  emphasised: 0.45,
  easeOut: [0.2, 0, 0, 1] as [number, number, number, number],
  easeIn: [0.4, 0, 1, 1] as [number, number, number, number],
  stagger: 0.035,
  staggerCap: 0.35,
  travel: 10,
} as const;

/** Minutes to cutoff under which a stuck order is shown as urgent. */
export const URGENT_MINUTES = 60;

/** Longest countdown the cutoff bar shows at full length. */
export const COUNTDOWN_SPAN_MINUTES = 240;

export const CAUSE_LABEL: Record<string, string> = {
  wave_not_released: "Missed wave",
  credit_hold: "Credit hold",
  stock_short_asrs: "AutoStore bin short",
  inventory_mismatch: "Short pick",
  port_down: "Port down",
  missing_master_data: "No item weight",
  hazmat_service: "Hazmat service",
  carrier_label_error: "Carrier label error",
};

export const ACTION_LABEL: Record<string, string> = {
  release_now: "Release now",
  release_hold: "Send to finance",
  emergency_replenish: "Emergency refill",
  cycle_count: "Cycle count",
  reassign_port: "Move to another port",
  fix_master_data: "Enter weight",
  change_service: "Change service",
  retry_label: "Retry label",
};

export const SERIES: Record<string, string> = { platform: "var(--s-platform)", today: "var(--s-today)" };
