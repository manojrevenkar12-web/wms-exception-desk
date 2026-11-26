import { Component, input, output } from "@angular/core";

@Component({
  selector: "wms-skeleton",
  template: `
    <div class="skel-page" role="status" aria-live="polite" [attr.aria-label]="label()">
      <div class="row">
        @for (i of tiles(); track i) {
          <div class="skel tile"></div>
        }
      </div>
      @for (i of rows(); track i) {
        <div class="skel line"></div>
      }
      <span class="visually-hidden">{{ label() }}…</span>
    </div>
  `,
  styleUrl: "./states.css",
})
export class Skeleton {
  readonly label = input("Loading");
  readonly tileCount = input(4);
  readonly rowCount = input(8);
  tiles = () => Array.from({ length: this.tileCount() }, (_, i) => i);
  rows = () => Array.from({ length: this.rowCount() }, (_, i) => i);
}

@Component({
  selector: "wms-error-state",
  template: `
    <div class="state error" role="alert">
      <span class="eyebrow">Could not load</span>
      <h2>{{ title() }}</h2>
      <p>{{ message() }}</p>
      <p class="hint">Start the API with <code>npm start</code> (port 3000), then retry.</p>
      <button type="button" class="btn" (click)="retry.emit()">Retry</button>
    </div>
  `,
  styleUrl: "./states.css",
})
export class ErrorState {
  readonly title = input("The desk did not answer.");
  readonly message = input.required<string>();
  readonly retry = output<void>();
}

@Component({
  selector: "wms-empty-state",
  template: `
    <div class="state">
      <span class="eyebrow">{{ eyebrow() }}</span>
      <h2>{{ title() }}</h2>
      <p><ng-content /></p>
    </div>
  `,
  styleUrl: "./states.css",
})
export class EmptyState {
  readonly eyebrow = input("Nothing here");
  readonly title = input.required<string>();
}
