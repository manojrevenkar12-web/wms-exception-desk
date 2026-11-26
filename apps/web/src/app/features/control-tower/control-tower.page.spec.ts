import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { label, summary, weight } from "../../testing/fixtures";
import { ControlTowerPage } from "./control-tower.page";

describe("ControlTowerPage", () => {
  let fixture: ComponentFixture<ControlTowerPage>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const answer = async (items = [label, weight]) => {
    http.expectOne("/api/desk/summary").flush(summary);
    http.expectOne("/api/exceptions").flush({ now: "15:10", items });
    await settle();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ControlTowerPage], providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ControlTowerPage);
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  it("shows a skeleton, then the stuck orders soonest cutoff first", async () => {
    expect(el().querySelector('[role="status"]')?.getAttribute("aria-label")).toContain("Loading");
    await answer();
    const rows = el().querySelectorAll("tbody tr");
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain("O7-0-00151");
    expect(el().querySelector('[aria-label="Desk summary"]')?.textContent).toContain("Stuck");
  });

  it("filters by cause with the chips", async () => {
    await answer();
    const chips = Array.from(el().querySelectorAll<HTMLButtonElement>(".chip"));
    chips.find((c) => c.textContent?.includes("No item weight"))!.click();
    fixture.detectChanges();
    const rows = el().querySelectorAll("tbody tr");
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain("O7-0-00001");
  });

  it("shows the error state and retries", async () => {
    http.expectOne("/api/desk/summary").flush({ message: "boom" }, { status: 500, statusText: "Server Error" });
    http.match("/api/exceptions").forEach((r) => r.flush({ now: "", items: [] }));
    await settle();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain("boom");
    el().querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    await answer();
    expect(el().querySelectorAll("tbody tr").length).toBe(2);
  });

  it("shows the empty state when nothing is stuck", async () => {
    await answer([]);
    expect(el().textContent).toContain("No stuck orders right now.");
  });
});
