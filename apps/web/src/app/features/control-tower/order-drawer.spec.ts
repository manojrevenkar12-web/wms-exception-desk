import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { detail, label, weight } from "../../testing/fixtures";
import { OrderDrawer } from "./order-drawer";

describe("OrderDrawer", () => {
  let fixture: ComponentFixture<OrderDrawer>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const open = async (x = weight) => {
    fixture.componentRef.setInput("orderId", x.orderId);
    fixture.detectChanges();
    http.expectOne(`/api/orders/${x.orderId}`).flush(detail(x));
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [OrderDrawer], providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OrderDrawer);
  });
  afterEach(() => http.verify());

  it("shows the diagnosis, evidence and event log", async () => {
    await open();
    expect(el().textContent).toContain("No item weight");
    expect(el().textContent).toContain("E_WEIGHT_MISSING");
    expect(el().querySelectorAll(".log li").length).toBe(2);
  });

  it("a fix that needs a person stays disabled until a name is given, and sends the name", async () => {
    await open();
    const btn = el().querySelector<HTMLButtonElement>(".btn-primary")!;
    expect(btn.disabled).toBeTrue();
    const input = el().querySelector<HTMLInputElement>(".name input")!;
    input.value = "A. Weber";
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    expect(btn.disabled).toBeFalse();
    btn.click();
    const req = http.expectOne(`/api/orders/${weight.orderId}/fix`);
    expect(req.request.body).toEqual({ action: "fix_master_data", confirmedBy: "A. Weber" });
    req.flush({ orderId: weight.orderId, action: "fix_master_data", effective: true, status: "moving", readyAt: "15:35", makesCutoff: true, message: "Order moving again" });
    await fixture.whenStable();
    http.expectOne(`/api/orders/${weight.orderId}`).flush({ ...detail(weight), status: "moving" });
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().textContent).toContain("makes the cutoff");
  });

  it("an automatic fix needs no name", async () => {
    await open(label);
    expect(el().querySelector(".name")).toBeNull();
    expect(el().querySelector<HTMLButtonElement>(".btn-primary")!.disabled).toBeFalse();
  });
});
