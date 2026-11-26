import { COUNTDOWN_SPAN_MINUTES, URGENT_MINUTES } from "../../core/tokens";

/** "1 h 05" or "45 min"; negative means past the cutoff. */
export function formatMinutes(min: number): string {
  if (min < 0) return `${formatMinutes(-min)} late`;
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

/** Share of the countdown bar still left, 0..1. */
export function remainingShare(minutesToCutoff: number): number {
  return Math.max(0, Math.min(1, minutesToCutoff / COUNTDOWN_SPAN_MINUTES));
}

export type Urgency = "late" | "urgent" | "ok";

/** Late: even fixed now it misses the cutoff. Urgent: fixable, but less than an hour left. */
export function urgency(minutesToCutoff: number, makesCutoffIfFixedNow: boolean): Urgency {
  if (!makesCutoffIfFixedNow) return "late";
  return minutesToCutoff < URGENT_MINUTES ? "urgent" : "ok";
}
