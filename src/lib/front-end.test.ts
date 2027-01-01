import { describe, expect, it } from "vitest";
import type { WhopPayment } from "./bronson-whop";
import { BUMP_1, BUMP_2, FRONT_END, frontEndScorecardGroup, frontEndStats, type FrontEndData } from "./front-end-metrics";

const pay = (buyerId: string, productId: string, gross: number, date = "2027-01-03", o: Partial<WhopPayment> = {}): WhopPayment => ({
  id: buyerId + productId, productId, product: "", buyer: null, buyerId, email: `${buyerId}@x.com`, phone: null, date, gross, refunded: 0, ...o,
});
const data: FrontEndData = {
  payments: [
    pay("a", FRONT_END, 20), pay("a", BUMP_1, 29), pay("a", BUMP_2, 49),
    pay("b", FRONT_END, 20), pay("b", BUMP_1, 29),
    pay("c", FRONT_END, 20, "2027-01-03", { phone: "+1 (555) 123-4567" }), pay("c", BUMP_2, 49), // skipped bump 1
    pay("d", FRONT_END, 20),
    pay("r", FRONT_END, 20, "2027-01-03", { refunded: 20 }),
    pay("e", FRONT_END, 20, "2027-01-01"),
    pay("a", "prod_other", 500),
  ],
  affiliate: [
    { date: "2027-01-04", leadEmail: "A@x.com " },
    { date: "2027-01-04", leadEmail: "other@x.com", leadPhone: "5551234567" },
    { date: "2026-12-01", leadEmail: "b@x.com" }, // before the front end, not an upsell
  ],
  visitors: new Map([["2027-01-01", 5], ["2027-01-03", 100]]),
  spend: new Map([["2026-12-28", 600], ["2027-01-03", 200]]),
};

describe("front end", () => {
  it("works out the eight numbers", () => {
    expect(frontEndStats(data, { start: "2027-01-03", end: "2027-01-03" })).toEqual({
      conversionRate: 0.04, bump1Rate: 0.5, bump2Rate: 0.5, sales: 4, cash: 236, aov: 59, affiliateRate: 0.5, cac: 50,
    });
  });

  it("keeps uncounted visitor days and older ad spend out", () => {
    const all = frontEndStats(data, { start: null, end: null });
    expect(all.conversionRate).toBe(0.04);
    expect(all.sales).toBe(5);
    expect(all.cac).toBe(40);
  });

  it("is blank, not zero, when nothing sold", () => {
    expect(frontEndStats(data, { start: "2027-01-05", end: "2027-01-05" })).toMatchObject({ conversionRate: null, bump1Rate: null, sales: 0, cash: 0, aov: null, cac: null });
  });

  it("holds today back on the scorecard", () => {
    const sales = frontEndScorecardGroup(data, ["2027-01-03", "2027-01-04"], "2027-01-04").rows.find((r) => r.key === "frontEnd.sales")!;
    expect(sales.days.map((d) => d.value)).toEqual([4, null]);
    expect(sales.week.value).toBe(4);
  });
});
