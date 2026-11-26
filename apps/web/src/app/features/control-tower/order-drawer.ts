import { Component, computed, effect, ElementRef, inject, input, output, signal, viewChild } from "@angular/core";
import { JsonPipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { animate } from "motion";
import { Api } from "../../core/api";
import { ACTION_LABEL, CAUSE_LABEL, motion as m } from "../../core/tokens";
import type { FixResult, Load, OrderDetail } from "../../core/types";
import { ErrorState } from "../../shared/ui/states";
import { formatMinutes } from "./countdown";

/** The order as the desk sees it: the log, the evidence, the fix, and who has to apply it. */
@Component({
  selector: "wms-order-drawer",
  imports: [FormsModule, ErrorState, JsonPipe],
  templateUrl: "./order-drawer.html",
  styleUrl: "./order-drawer.css",
})
export class OrderDrawer {
  private readonly api = inject(Api);
  readonly orderId = input.required<string>();
  readonly closed = output<void>();
  readonly changed = output<void>();

  readonly state = signal<Load<OrderDetail>>({ status: "loading" });
  readonly person = signal("");
  readonly busy = signal(false);
  readonly result = signal<FixResult | null>(null);
  readonly fixError = signal<string | null>(null);
  private readonly panel = viewChild<ElementRef<HTMLElement>>("panel");

  readonly CAUSE = CAUSE_LABEL;
  readonly ACTION = ACTION_LABEL;
  readonly fmt = formatMinutes;

  readonly order = computed(() => {
    const s = this.state();
    return s.status === "ready" ? s.data : null;
  });
  readonly needsPerson = computed(() => !!this.order() && !this.order()!.automatic);
  readonly canFix = computed(() => {
    const o = this.order();
    return !!o && !!o.suggestedAction && o.status === "stuck" && !this.busy() && (!this.needsPerson() || this.person().trim().length > 1);
  });

  constructor() {
    effect(() => {
      const id = this.orderId();
      this.result.set(null);
      this.fixError.set(null);
      void this.load(id);
    });
    effect(() => {
      const el = this.panel()?.nativeElement;
      if (el && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        animate(el, { transform: ["translateX(24px)", "translateX(0px)"], opacity: [0, 1] }, { duration: m.standard, ease: m.easeOut });
      }
    });
  }

  async load(id = this.orderId()): Promise<void> {
    this.state.set({ status: "loading" });
    try {
      this.state.set({ status: "ready", data: await this.api.order(id) });
    } catch (e) {
      this.state.set({ status: "error", message: (e as Error).message });
    }
  }

  async apply(): Promise<void> {
    const o = this.order();
    if (!o?.suggestedAction) return;
    this.busy.set(true);
    this.fixError.set(null);
    try {
      this.result.set(await this.api.fix(o.orderId, o.suggestedAction, this.needsPerson() ? this.person().trim() : undefined));
      this.changed.emit();
      await this.load();
    } catch (e) {
      this.fixError.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  alsoCould(o: OrderDetail): string {
    return o.diagnosis.candidates.slice(1).map((c) => this.CAUSE[c] ?? c).join(", ");
  }

  confidenceLabel(c: number): string {
    return c >= 0.9 ? "high" : c >= 0.8 ? "good" : "low: a person decides";
  }
}
