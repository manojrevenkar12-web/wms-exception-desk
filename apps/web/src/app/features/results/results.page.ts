import { DecimalPipe } from "@angular/common";
import { Component, computed, inject, signal, type OnInit } from "@angular/core";
import { Api } from "../../core/api";
import { Reveal } from "../../core/reveal";
import { CAUSE_LABEL } from "../../core/tokens";
import type { Load, Results, Stat } from "../../core/types";
import { BarList, type Bar } from "../../shared/ui/bar-list";
import { EmptyState, ErrorState, Skeleton } from "../../shared/ui/states";

/** The comparison the README reports: every design on the same simulated days. */
@Component({
  selector: "wms-results",
  imports: [Skeleton, ErrorState, EmptyState, BarList, Reveal, DecimalPipe],
  templateUrl: "./results.page.html",
  styleUrl: "./results.page.css",
})
export class ResultsPage implements OnInit {
  private readonly api = inject(Api);
  readonly state = signal<Load<Results>>({ status: "loading" });
  readonly CAUSE = CAUSE_LABEL;
  readonly causes = Object.keys(CAUSE_LABEL);

  readonly r = computed(() => {
    const s = this.state();
    return s.status === "ready" ? s.data : null;
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set({ status: "loading" });
    try {
      const r = await this.api.results();
      this.state.set(Object.keys(r.summary ?? {}).length ? { status: "ready", data: r } : { status: "empty" });
    } catch (e) {
      this.state.set({ status: "error", message: (e as Error).message });
    }
  }

  stat(design: string, metric: string): Stat {
    return (this.r()?.summary[design]?.[metric] as Stat) ?? { mean: 0, sd: 0 };
  }

  bars(metric: string): Bar[] {
    return (this.r()?.designs ?? []).map((d) => ({ key: d.name, label: d.label, stat: this.stat(d.name, metric), tone: d.name === "platform" ? "platform" : d.name === "today" ? "today" : "other" }));
  }

  byCause(design: string, cause: string): { incidents: number; missed: number } {
    return this.r()?.summary[design]?.by_cause?.[cause] ?? { incidents: 0, missed: 0 };
  }

  heldReleased(design: string): number {
    const r = this.r();
    return r ? Math.round(this.stat(design, "held_released").mean * r.meta.seeds.length) : 0;
  }

  readonly one = (v: number) => v.toFixed(1);
  readonly pct = (v: number) => `${Math.round(v * 100)}%`;
}
