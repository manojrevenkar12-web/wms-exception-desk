import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configure } from "../src/setup";

describe("wms-exception-desk API", () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configure(mod.createNestApplication());
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => http().post("/api/desk/reset").expect(204));

  const first = async (cause: string) => (await http().get(`/api/exceptions?cause=${cause}`).expect(200)).body.items[0];

  it("health and summary", async () => {
    expect((await http().get("/api/health").expect(200)).body.status).toBe("ok");
    const s = (await http().get("/api/desk/summary").expect(200)).body;
    expect(s.now).toMatch(/^\d\d:\d\d$/);
    expect(s.stuck).toBeGreaterThan(0);
  });

  it("lists exceptions, soonest cutoff first, filterable by cause", async () => {
    const { items } = (await http().get("/api/exceptions").expect(200)).body;
    expect(items.length).toBeGreaterThan(10);
    for (let i = 1; i < items.length; i++) expect(items[i].minutesToCutoff).toBeGreaterThanOrEqual(items[i - 1].minutesToCutoff);
    const holds = (await http().get("/api/exceptions?cause=credit_hold").expect(200)).body.items;
    expect(holds.every((x: { cause: string }) => x.cause === "credit_hold")).toBe(true);
  });

  it("order detail has the log, the evidence and the fix", async () => {
    const x = await first("carrier_label_error");
    const o = (await http().get(`/api/orders/${x.orderId}`).expect(200)).body;
    expect(o.events[0].type).toBe("ORDER_CREATED");
    expect(o.diagnosis.cause).toBe("carrier_label_error");
    expect(o.fixLabel).toMatch(/label/i);
    await http().get("/api/orders/NOPE").expect(404);
  });

  it("applies an automatic fix and the order moves", async () => {
    const x = await first("carrier_label_error");
    const r = (await http().post(`/api/orders/${x.orderId}/fix`).send({ action: "retry_label" }).expect(200)).body;
    expect(r).toMatchObject({ effective: true, status: "moving" });
    await http().post(`/api/orders/${x.orderId}/fix`).send({ action: "retry_label" }).expect(409);
  });

  it("refuses a person-only fix without a name, accepts it with one", async () => {
    const x = await first("missing_master_data");
    const no = (await http().post(`/api/orders/${x.orderId}/fix`).send({ action: "fix_master_data" }).expect(403)).body;
    expect(no.code).toBe("needs_person");
    const ok = (await http().post(`/api/orders/${x.orderId}/fix`).send({ action: "fix_master_data", confirmedBy: "A. Weber" }).expect(200)).body;
    expect(ok.effective).toBe(true);
  });

  it("never releases a credit-held order, and validates the body", async () => {
    const x = await first("credit_hold");
    const r = (await http().post(`/api/orders/${x.orderId}/fix`).send({ action: "release_now" }).expect(403)).body;
    expect(r.code).toBe("blocked_by_hold");
    await http().post(`/api/orders/${x.orderId}/fix`).send({ action: "delete_order" }).expect(400);
    await http().post(`/api/orders/${x.orderId}/fix`).send({ action: "release_now", extra: 1 }).expect(400);
  });

  it("serves the generated results", async () => {
    const r = (await http().get("/api/results").expect(200)).body;
    expect(r.designs.map((d: { name: string }) => d.name)).toContain("platform");
    expect(r.summary.platform.missed_per_1k.mean).toBeLessThan(r.summary.today.missed_per_1k.mean);
  });

  describe("GraphQL", () => {
    const gql = (query: string, variables?: object) => http().post("/graphql").send({ query, variables }).expect(200);

    it("queries exceptions and one order with its events", async () => {
      const list = (await gql("{ exceptions(cause: \"port_down\") { orderId cause evidence } summary { now stuck } }")).body.data;
      expect(list.summary.stuck).toBeGreaterThan(0);
      const any = (await gql("{ exceptions { orderId } }")).body.data.exceptions[0];
      const o = (await gql("query($id: String!) { order(id: $id) { orderId cause candidates events { at type data } } }", { id: any.orderId })).body.data.order;
      expect(o.events.length).toBeGreaterThan(0);
      expect(() => JSON.parse(o.events[0].data)).not.toThrow();
    });

    it("applies a fix by mutation and reports a refusal as an error code", async () => {
      const x = await first("missing_master_data");
      const m = "mutation($i: ApplyFixInput!) { applyFix(input: $i) { effective status message } }";
      const refused = (await gql(m, { i: { orderId: x.orderId, action: "fix_master_data" } })).body;
      expect(refused.errors[0].extensions.code).toBe("NEEDS_PERSON");
      const ok = (await gql(m, { i: { orderId: x.orderId, action: "fix_master_data", confirmedBy: "A. Weber" } })).body.data.applyFix;
      expect(ok.effective).toBe(true);
    });
  });
});
