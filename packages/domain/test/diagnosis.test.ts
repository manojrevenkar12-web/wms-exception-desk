import { describe, expect, it } from "vitest";
import type { LogEvent, OrderState } from "../src/cases";
import { diagnose } from "../src/diagnosis";
import { FIX, fixes } from "../src/fixes";
import { toMin } from "../src/time";

const base: OrderState = {
  id: "O1",
  status: "PACKED",
  carrier: "DHL",
  carrierHazmat: true,
  cutoff: toMin("17:30"),
  wave: toMin("11:00"),
  hold: null,
  port: 3,
  lines: [{ lineNo: 1, sku: "SKU-0001", qty: 2, asrs: true, hazmat: false, weightKnown: true, binQty: 20 }],
};
const ev = (t: string, type: string, data: LogEvent["data"] = {}): LogEvent => ({ t: toMin(t), type, data });
const flow = [ev("10:40", "ORDER_CREATED"), ev("11:00", "WAVE_RELEASED"), ev("11:02", "ALLOCATED"), ev("11:02", "PICK_TASK", { port: 3 })];

describe("diagnosis", () => {
  it("reads each label error code", () => {
    const done = [...flow, ev("11:14", "PICK_DONE"), ev("11:22", "PACKED")];
    for (const [code, cause] of [
      ["E_WEIGHT_MISSING", "missing_master_data"],
      ["E_SERVICE_NOT_ALLOWED", "hazmat_service"],
      ["E_CARRIER_5XX", "carrier_label_error"],
    ]) {
      const d = diagnose(base, [...done, ev("11:23", "LABEL_FAILED", { code, carrier: "DHL" })]);
      expect(d.cause).toBe(cause);
      expect(d.confidence).toBeGreaterThanOrEqual(0.9);
      expect(d.evidence[0]).toContain(code);
    }
  });

  it("falls back to the order state when the label error is missing from the log", () => {
    const done = [...flow, ev("11:14", "PICK_DONE"), ev("11:22", "PACKED")];
    const noWeight = { ...base, lines: [...base.lines, { lineNo: 2, sku: "SKU-NW", qty: 1, asrs: false, hazmat: false, weightKnown: false, binQty: null }] };
    expect(diagnose(noWeight, done).cause).toBe("missing_master_data");
    const hazmat = { ...base, carrier: "DPD", carrierHazmat: false, lines: [...base.lines, { lineNo: 2, sku: "SKU-HZ", qty: 1, asrs: true, hazmat: true, weightKnown: true, binQty: 5 }] };
    expect(diagnose(hazmat, done).cause).toBe("hazmat_service");
    const unclear = diagnose(base, done);
    expect(unclear.cause).toBe("carrier_label_error");
    expect(unclear.confidence).toBeLessThan(0.8); // below the gate: a person decides
  });

  it("never mistakes a credit hold for a missed wave when it can read the order header", () => {
    const created = { ...base, status: "CREATED" as const, hold: "CREDIT" as const };
    const log = [ev("10:40", "ORDER_CREATED")]; // HOLD_SET lost from the log
    expect(diagnose(created, log, "state_and_log").cause).toBe("credit_hold");
    expect(diagnose(created, log, "log_only").cause).toBe("wave_not_released");
    expect(FIX.credit_hold.automatic).toBe(false);
  });

  it("separates a dead port from a short pick, and admits doubt when both facts are missing", () => {
    const picking = { ...base, status: "PICKING" as const };
    expect(diagnose(picking, [...flow, ev("11:00", "PORT_DOWN", { port: 3 })]).cause).toBe("port_down");
    expect(diagnose(picking, [...flow, ev("11:06", "SHORT_PICK", { line: 1, expected: 2, found: 0 })]).cause).toBe("inventory_mismatch");
    const doubt = diagnose(picking, flow);
    expect(doubt.confidence).toBeLessThan(0.8);
    expect(doubt.candidates).toEqual(["port_down", "inventory_mismatch"]);
  });

  it("ignores a short pick that was already reallocated", () => {
    const picking = { ...base, status: "PICKING" as const };
    const log = [...flow, ev("11:05", "SHORT_PICK", { line: 1, expected: 2, found: 0 }), ev("11:08", "REALLOCATED", { line: 1 }), ev("11:00", "PORT_DOWN", { port: 3 })];
    expect(diagnose(picking, log).cause).toBe("port_down");
  });

  it("reads a stock shortage from the bin quantity even without the allocation error", () => {
    const released = { ...base, status: "RELEASED" as const, lines: [{ ...base.lines[0], binQty: 1 }] };
    expect(diagnose(released, flow.slice(0, 2)).cause).toBe("stock_short_asrs");
  });

  it("each cause has exactly one fix and only reversible fixes are automatic", () => {
    expect(fixes("retry_label", "carrier_label_error")).toBe(true);
    expect(fixes("retry_label", "missing_master_data")).toBe(false);
    const automatic = Object.entries(FIX).filter(([, r]) => r.automatic).map(([c]) => c).sort();
    expect(automatic).toEqual(["carrier_label_error", "port_down", "stock_short_asrs", "wave_not_released"]);
  });
});
