import { Component, computed, inject, signal, type OnInit } from "@angular/core";
import { Api } from "../../core/api";
import { Reveal } from "../../core/reveal";
import { ACTION_LABEL, CAUSE_LABEL } from "../../core/tokens";
import type { Exception, Load, Summary } from "../../core/types";
import { EmptyState, ErrorState, Skeleton } from "../../shared/ui/states";
import { formatMinutes, remainingShare, urgency } from "./countdown";
import { OrderDrawer } from "./order-drawer";

interface Board {
  summary: Summary;
  items: Exception[];
}

/** Stuck orders, soonest carrier cutoff first, with the cause and the fix the desk proposes. */
@Component({
  selector: "wms-control-tower",
  imports: [Skeleton, ErrorState, EmptyState, OrderDrawer, Reveal],
  templateUrl: "./control-tower.page.html",
  styleUrl: "./control-tower.page.css",
})
export class ControlTowerPage implements OnInit {
  private readonly api = inject(Api);
  readonly state = signal<Load<Board>>({ status: "loading" });
  readonly cause = signal<string | null>(null);
  readonly open = signal<string | null>(null);
  readonly running = signal(false);
  readonly note = signal<string | null>(null);

  readonly CAUSE = CAUSE_LABEL;
  readonly ACTION = ACTION_LABEL;
  readonly fmt = formatMinutes;
  readonly share = remainingShare;
  readonly urgency = urgency;

  readonly board = computed(() => {
    const s = this.state();
    return s.status === "ready" ? s.data : null;
  });
  readonly rows = computed(() => {
    const b = this.board();
    const c = this.cause();
    return b ? b.items.filter((x) => !c || x.cause === c) : [];
  });
  readonly causes = computed(() => Object.entries(this.board()?.summary.byCause ?? {}).sort((a, b) => b[1] - a[1]));
  readonly automaticNow = computed(() => (this.board()?.items ?? []).filter((x) => x.status === "stuck" && x.automatic && x.suggestedAction));

  ngOnInit(): void {
    void this.load();
  }

  async load(quiet = false): Promise<void> {
    if (!quiet) this.state.set({ status: "loading" });
    try {
      const [summary, ex] = await Promise.all([this.api.summary(), this.api.exceptions()]);
      this.state.set(ex.items.length ? { status: "ready", data: { summary, items: ex.items } } : { status: "empty" });
    } catch (e) {
      this.state.set({ status: "error", message: (e as Error).message });
    }
  }

  /** Runs every fix that is safe without a person and passed the confidence gate. */
  async runAutomatic(): Promise<void> {
    const todo = this.automaticNow();
    this.running.set(true);
    let moved = 0;
    for (const x of todo) {
      try {
        if ((await this.api.fix(x.orderId, x.suggestedAction!)).effective) moved++;
      } catch {
        /* a refusal leaves the order for a person */
      }
    }
    this.note.set(`${moved} of ${todo.length} orders moving again; the rest wait for a person.`);
    this.running.set(false);
    await this.load(true);
  }

  async reset(): Promise<void> {
    await this.api.reset();
    this.note.set(null);
    await this.load();
  }

  pickCause(c: string | null): void {
    this.cause.set(this.cause() === c ? null : c);
  }
}
