import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { firstValueFrom } from "rxjs";
import type { Exception, FixResult, OrderDetail, Results, Summary } from "./types";

/** REST client for the NestJS API. Errors come back as plain messages the screens can show. */
@Injectable({ providedIn: "root" })
export class Api {
  private readonly http = inject(HttpClient);

  summary(): Promise<Summary> {
    return this.get<Summary>("/api/desk/summary");
  }

  exceptions(): Promise<{ now: string; items: Exception[] }> {
    return this.get("/api/exceptions");
  }

  order(id: string): Promise<OrderDetail> {
    return this.get(`/api/orders/${encodeURIComponent(id)}`);
  }

  results(): Promise<Results> {
    return this.get("/api/results");
  }

  async fix(id: string, action: string, confirmedBy?: string): Promise<FixResult> {
    try {
      return await firstValueFrom(this.http.post<FixResult>(`/api/orders/${encodeURIComponent(id)}/fix`, confirmedBy ? { action, confirmedBy } : { action }));
    } catch (e) {
      throw new Error(message(e));
    }
  }

  async reset(): Promise<void> {
    await firstValueFrom(this.http.post("/api/desk/reset", {}));
  }

  private async get<T>(url: string): Promise<T> {
    try {
      return await firstValueFrom(this.http.get<T>(url));
    } catch (e) {
      throw new Error(message(e));
    }
  }
}

export function message(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    const body = e.error as { message?: string | { message?: string } } | null;
    const m = typeof body?.message === "string" ? body.message : typeof body?.message === "object" ? body.message?.message : undefined;
    return m ?? (e.status === 0 ? "The API is not reachable" : `${e.status} ${e.statusText}`);
  }
  return e instanceof Error ? e.message : String(e);
}
