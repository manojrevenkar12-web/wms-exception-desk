/**
 * Generated results: the README block, reports/RESULTS.md. Never edit their output by hand.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config";
import { DESIGNS } from "./run";
import { CAUSES } from "./world";

export const START = "<!-- results:start -->";
export const END = "<!-- results:end -->";

type Stat = { mean: number; sd: number };
type DesignSummary = Record<string, Stat> & { by_cause: Record<string, { incidents: number; missed: number }> };
export interface Results {
  split: string;
  seeds: number[];
  code_hash: string;
  config_hash: string;
  summary: Record<string, DesignSummary>;
}

export function load(split: "dev" | "heldout", root = ROOT): Results | null {
  const p = join(root, "results", split, "results.json");
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as Results) : null;
}

const f0 = (x: number) => x.toLocaleString("en-GB", { maximumFractionDigits: 0 });
const f1 = (x: number) => x.toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (x: number) => `${Math.round(100 * x)}%`;
const ms = (s: Stat, f = f1) => (s.sd ? `${f(s.mean)} ± ${f(s.sd)}` : f(s.mean));
const LABEL = Object.fromEntries(DESIGNS.map((d) => [d.name, d.label]));

export function headline(r: Results): string {
  const s = r.summary;
  const t = s.today;
  const p = s.platform;
  const tw = s.today_wave_refill;
  const ng = s.no_gate;
  const lo = s.log_only;
  const n = r.seeds.length;
  return [
    `- **Orders that miss their carrier cutoff after getting stuck**: ${f1(p.missed_per_1k.mean)} per 1,000 orders with the desk, against ${f1(t.missed_per_1k.mean)} today.`,
    `- **Time before anyone notices a stuck order**: median ${f0(p.minutes_unnoticed.mean)} minutes, against ${f0(t.minutes_unnoticed.mean)} today, when the shift lead reads the backlog report.`,
    `- **Customer-service time**: ${f1(p.support_hours_per_1k.mean)} hours per 1,000 orders against ${f1(t.support_hours_per_1k.mean)}; ${pct(p.automatic_share.mean)} of stuck orders are fixed without a person.`,
    `- **Wave-aware refill**: ${f1(tw.stockout_lines_per_1k.mean)} AutoStore lines short at allocation per 1,000 lines, against ${f1(t.stockout_lines_per_1k.mean)} with min/max, using ${f1(tw.refill_moves_per_1k.mean)} refill moves instead of ${f1(t.refill_moves_per_1k.mean)}.`,
    `- **What the guards are for**: without the confidence gate, wrong automatic fixes rise from ${f1(p.wrong_actions_per_1k.mean)} to ${f1(ng.wrong_actions_per_1k.mean)} per 1,000 orders; reading the log without the order header, the desk released ${f0(lo.held_released.mean * n)} credit-held orders across ${n} seeds (the platform: ${f0(p.held_released.mean * n)}).`,
  ].join("\n") + "\n";
}

export function tables(r: Results, dev: Results | null): string {
  const s = r.summary;
  const L: string[] = [
    `Split: **${r.split}** · seeds: ${r.seeds.length} · code \`${r.code_hash}\` · config \`${r.config_hash}\`. Each seed is 5 warehouse days of 1,500 orders. Mean ± standard deviation across seeds; every design saw the same orders, faults and log gaps.`,
    "",
    "#### Designs",
    "",
    "| Design | Missed cutoff / 1k orders | Stuck orders / 1k | Minutes unnoticed (median) | Support hours / 1k | Fixed automatically | Wrong fixes / 1k | Credit holds released |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for (const d of DESIGNS) {
    const m = s[d.name];
    L.push(`| ${d.label} | ${ms(m.missed_per_1k)} | ${ms(m.incidents_per_1k)} | ${f0(m.minutes_unnoticed.mean)} | ${ms(m.support_hours_per_1k)} | ${pct(m.automatic_share.mean)} | ${ms(m.wrong_actions_per_1k)} | ${f0(m.held_released.mean * r.seeds.length)} |`);
  }
  L.push("", "#### Refill policy", "", "| Policy | AutoStore lines short at allocation / 1k lines | Refill moves / 1k lines |", "|---|---:|---:|");
  L.push(`| Min/max (refill bins at 20%) | ${ms(s.today.stockout_lines_per_1k)} | ${ms(s.today.refill_moves_per_1k)} |`);
  L.push(`| Wave-aware (refill what the next wave needs) | ${ms(s.today_wave_refill.stockout_lines_per_1k)} | ${ms(s.today_wave_refill.refill_moves_per_1k)} |`);
  L.push("", "#### By cause (pooled over seeds)", "", "| Cause | Stuck today | Missed today | Stuck, platform | Missed, platform | Fix | Automatic |", "|---|---:|---:|---:|---:|---|---|");
  const FIXES: Record<string, [string, boolean]> = {
    wave_not_released: ["release now", true],
    credit_hold: ["finance releases the hold", false],
    stock_short_asrs: ["emergency refill", true],
    inventory_mismatch: ["cycle count, reallocate", false],
    port_down: ["move to a working port", true],
    missing_master_data: ["enter the weight", false],
    hazmat_service: ["book a hazmat service", false],
    carrier_label_error: ["retry the label", true],
  };
  for (const c of CAUSES) {
    const a = s.today.by_cause[c];
    const b = s.platform.by_cause[c];
    L.push(`| ${c.replace(/_/g, " ")} | ${a.incidents} | ${a.missed} | ${b.incidents} | ${b.missed} | ${FIXES[c][0]} | ${FIXES[c][1] ? "yes" : "no, a person"} |`);
  }
  if (dev && r.split === "heldout") {
    const d = dev.summary.platform;
    const h = s.platform;
    L.push("", "#### Dev vs held-out (platform)", "", "| Metric | Dev | Held-out |", "|---|---:|---:|");
    L.push(`| Missed cutoff / 1k orders | ${f1(d.missed_per_1k.mean)} | ${f1(h.missed_per_1k.mean)} |`);
    L.push(`| Support hours / 1k orders | ${f1(d.support_hours_per_1k.mean)} | ${f1(h.support_hours_per_1k.mean)} |`);
    L.push(`| Fixed automatically | ${pct(d.automatic_share.mean)} | ${pct(h.automatic_share.mean)} |`);
  }
  return L.join("\n") + "\n";
}

export function buildAll(root = ROOT, write = true): Map<string, string> {
  const held = load("heldout", root);
  const dev = load("dev", root);
  const r = held ?? dev;
  if (!r) throw new Error("no results yet: run `npm run sim -- --split dev`");
  const head = headline(r);
  const tabs = tables(r, dev);
  const out = new Map<string, string>();
  out.set(join(root, "reports", "RESULTS.md"), `# Results\n\n_Generated by \`npm run report\`. Do not edit by hand._\n\n## Headline\n\n${head}\n## Tables\n\n${tabs}`);
  const readme = join(root, "README.md");
  if (existsSync(readme)) {
    const text = readFileSync(readme, "utf8");
    if (text.includes(START) && text.includes(END)) {
      const [pre, rest] = text.split(START);
      const post = rest.split(END)[1];
      out.set(readme, `${pre}${START}\n${head}\n${tabs}${END}${post}`);
    }
  }
  if (write) for (const [p, t] of out) writeFileSync(p, t);
  return out;
}

export function check(root = ROOT): string[] {
  return [...buildAll(root, false)].filter(([p, t]) => !existsSync(p) || readFileSync(p, "utf8") !== t).map(([p]) => p);
}

export { LABEL };
