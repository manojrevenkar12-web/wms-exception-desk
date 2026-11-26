import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { results } from "../../testing/fixtures";
import { ResultsPage } from "./results.page";

describe("ResultsPage", () => {
  it("renders headline tiles and a bar per design", async () => {
    TestBed.configureTestingModule({ imports: [ResultsPage], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ResultsPage);
    fixture.detectChanges();
    http.expectOne("/api/results").flush(results);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[aria-label="Headline results"]')?.textContent).toContain("4.0");
    expect(el.querySelectorAll('[data-testid^="bar-"]').length).toBe(6);
    http.verify();
  });

  it("shows the empty state when there are no results", async () => {
    TestBed.configureTestingModule({ imports: [ResultsPage], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ResultsPage);
    fixture.detectChanges();
    http.expectOne("/api/results").flush({ ...results, summary: {} });
    await fixture.whenStable();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain("Nothing has been simulated.");
  });
});
