import { afterNextRender, Component, computed, input, signal } from "@angular/core";
import type { Stat } from "../../core/types";

export interface Bar {
  key: string;
  label: string;
  stat: Stat;
  tone?: "platform" | "today" | "other";
}

/** Horizontal bars on one baseline; the label always names the design, so colour is never the only signal. */
@Component({
  selector: "wms-bar-list",
  template: `
    <figure class="bars" [attr.aria-label]="caption()">
      <figcaption class="eyebrow">{{ caption() }} · {{ higherIsBetter() ? "higher is better" : "lower is better" }}</figcaption>
      @for (b of bars(); track b.key; let i = $index) {
        <div
          class="row"
          tabindex="0"
          [class.hover]="hover() === b.key"
          (pointerenter)="hover.set(b.key)"
          (pointerleave)="hover.set(null)"
          (focus)="hover.set(b.key)"
          (blur)="hover.set(null)"
          [attr.data-testid]="'bar-' + b.key"
          [attr.aria-label]="b.label + ': ' + format()(b.stat.mean)"
        >
          <span class="label" [class.strong]="b.tone === 'platform'">{{ b.label }}</span>
          <span class="track" aria-hidden="true">
            <span class="fill" [class]="'fill ' + (b.tone ?? 'other')" [style.transform]="'scaleX(' + (shown() ? b.stat.mean / max() : 0) + ')'" [style.transition-delay]="i * 35 + 'ms'"></span>
          </span>
          <span class="value mono">
            {{ format()(b.stat.mean) }}
            @if (hover() === b.key && b.stat.sd > 0) {
              <span class="sd">±{{ format()(b.stat.sd) }}</span>
            }
          </span>
        </div>
      }
    </figure>
  `,
  styleUrl: "./bar-list.css",
})
export class BarList {
  readonly bars = input.required<Bar[]>();
  readonly caption = input.required<string>();
  readonly format = input<(v: number) => string>((v) => v.toFixed(1));
  readonly higherIsBetter = input(false);
  readonly hover = signal<string | null>(null);
  readonly max = computed(() => Math.max(...this.bars().map((b) => b.stat.mean), 1e-9));
  /** bars grow from the baseline once, after the first render (transform only) */
  readonly shown = signal(false);

  constructor() {
    afterNextRender(() => requestAnimationFrame(() => this.shown.set(true)));
  }
}
