import { describe, expect, it } from "vitest";
import { whopCashByDay, whopCashFields } from "./bronson-whop-cash";
import { BRONSON_AI_PRODUCT, summarizeWhop, toPayment, toSubscription } from "./bronson-whop";

const pay = (o: Record<string, unknown>) =>
  toPayment({ id: "p", status: "paid", substatus: "succeeded", paid_at: "2026-12-17T15:00:00Z", usd_total: 47, refunded_amount: 0, user: { id: "u1", name: "A" }, product: { id: "prod_sop", title: "SOP Bundle" }, ...o });
const sub = (o: Record<string, unknown>) =>
  toSubscription({ status: "active", renewal_price: { amount: "97.00" }, billing_period_days: 30, created_at: "2026-12-17T15:00:00Z", ...o });
const all = { start: null, end: null };

describe("bronson whop", () => {
  it("counts template orders and leaves out Ecom MBA, unpaid and refunded ones", () => {
    const payments = [
      pay({}),
      pay({ id: "p2", usd_total: 27 }),
      pay({ id: "p3", substatus: "auto_refunded" }),
      pay({ id: "p4", status: "open" }),
      pay({ id: "p5", product: { id: "prod_HqjRK5cXGuLAV", title: "Ecom MBA" }, usd_total: 2500 }),
    ].filter((p) => p !== null);
    const { addOns } = summarizeWhop({ products: [{ id: "prod_new", title: "New", archived: false }], payments, subscriptions: [] }, all);
    expect(addOns).toMatchObject({ orders: 2, cash: 74, buyers: 1, refunds: 1 });
    expect(addOns.products.map((p) => p.title)).toEqual(["SOP Bundle", "New"]);
  });

  it("dates a late-night payment by US Eastern", () => {
    expect(pay({ paid_at: "2026-12-18T03:00:00Z" })?.date).toBe("2026-12-17");
  });

  it("adds up MRR at what each member pays, without trials or ended members", () => {
    const subscriptions = [
      sub({}),
      sub({ renewal_price: { amount: "147.00" }, cancel_at_period_end: true }),
      sub({ renewal_price: { amount: "970.00" }, billing_period_days: 300 }),
      sub({ status: "trialing" }),
      sub({ status: "canceled", canceled_at: "2026-12-17T15:00:00Z" }),
    ];
    const payments = [pay({ product: { id: BRONSON_AI_PRODUCT, title: "Bronson AI" }, usd_total: 97 })].filter((p) => p !== null);
    const { ai, addOns } = summarizeWhop({ products: [], payments, subscriptions }, all);
    expect(ai).toEqual({ mrr: 341, active: 3, cancelling: 1, started: 5, ended: 1, cash: 97 });
    expect(addOns.orders).toBe(0);
  });

  it("leaves the $27 VIP upgrade out, since the form already logs it as VIP", () => {
    const vip = [pay({ product: { id: "prod_fJLT3PMWAuiPm", title: "Starter Kit" }, usd_total: 27 })].filter((p) => p !== null);
    expect(summarizeWhop({ products: [], payments: vip, subscriptions: [] }, all).addOns.orders).toBe(0);
    expect(whopCashByDay(vip, new Map()).size).toBe(0);
  });

  it("splits cash by the buyer's opt-in and never counts Bronson AI twice", () => {
    const ai = { id: BRONSON_AI_PRODUCT, title: "Bronson AI" };
    const payments = [
      pay({ user: { id: "u1", email: "Paid@x.com" } }),
      pay({ id: "p2", user: { id: "u2", email: "unknown@x.com" } }),
      pay({ id: "p3", product: ai, usd_total: 97 }),
    ].filter((p) => p !== null);
    const day = whopCashByDay(payments, new Map([["paid@x.com", "Base44 Paid"]])).get("2026-12-17")!;
    expect(day).toEqual({ addOns: { paid: 47, organic: 47 }, ai: { paid: 0, organic: 97 } });
    const form = (n: number | null) => ({ bronsonAiCash: n, bronsonAiCashPaid: n, bronsonAiCashOrganic: null });
    expect(whopCashFields(day, form(null))).toMatchObject({ bronsonAiCash: 97, bronsonAiCashPaid: 0, bronsonAiCashOrganic: 97 });
    expect(whopCashFields(day, form(97))).toEqual({ addOnCashPaid: 47, addOnCashOrganic: 47 });
  });

  it("always counts front end cash as paid", () => {
    const unlock = { id: "prod_4slnc1gAIQBJb", title: "AI Store Unlock" };
    const payment = pay({ product: unlock, usd_total: 20, user: { id: "u1", email: "organic@x.com" } })!;
    const split = (date: string) => whopCashByDay([{ ...payment, date }], new Map([["organic@x.com", "Organic"]])).get(date)!.addOns;
    expect(split("2027-01-01")).toEqual({ paid: 20, organic: 0 });
    expect(split("2026-12-20")).toEqual({ paid: 0, organic: 20 }); // before the front end launched
  });

  it("takes low ticket cash from Cortana, and Whop's only where Cortana has none", () => {
    const unlock = { id: "prod_4slnc1gAIQBJb", title: "AI Store Unlock" };
    const at = (date: string) => ({ ...pay({ product: unlock, usd_total: 20.01 })!, date });
    const days = whopCashByDay([at("2027-01-01"), at("2027-01-02")], new Map(), new Map([["2027-01-01", 49], ["2027-01-03", 20]]));
    expect(Object.fromEntries([...days].map(([d, v]) => [d, v.frontEnd]))).toEqual({ "2027-01-01": 49, "2027-01-02": 20.01, "2027-01-03": 20 });
    expect(whopCashFields(days.get("2027-01-01")!, { bronsonAiCash: null, bronsonAiCashPaid: null, bronsonAiCashOrganic: null }).frontEndCash).toBe(49);
    expect(Object.fromEntries([...days].map(([d, v]) => [d, v.addOns.paid]))).toEqual({ "2027-01-01": 49, "2027-01-02": 20.01, "2027-01-03": 20 });
  });
});
