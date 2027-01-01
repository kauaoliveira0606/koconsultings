import { describe, expect, it } from "vitest";
import { dayOrders, frontEndScorecardGroup, frontEndStats, type FrontEndData } from "./front-end-metrics";

const person = (id: string, date: string, phone: string | null = null) => ({ date, email: `${id}@x.com`, phone });
const data: FrontEndData = {
  days: new Map([
    ["2026-12-31", { orders: 2, cash: 49, spend: 200 }],
    ["2027-01-03", { orders: 17, cash: 414, spend: 440 }],
  ]),
  buyers: [person("e", "2026-12-31"), person("a", "2027-01-03"), person("b", "2027-01-03"), person("c", "2027-01-03", "+1 (555) 123-4567"), person("d", "2027-01-03")],
  affiliate: [
    { date: "2027-01-04", email: "A@x.com " },
    { date: "2027-01-04", email: "other@x.com", phone: "5551234567" },
    { date: "2026-12-01", email: "b@x.com" }, // before the front end, not an upsell
  ],
  closes: [],
  clients: [{ date: "2027-01-09", email: "a@x.com" }, { date: "2026-12-20", email: "b@x.com" }],
  bookings: [{ date: "2027-01-03", email: "a@x.com" }, { date: "2027-01-05", email: "D@x.com" }, { date: "2027-01-05", email: "z@x.com" }],
  checkouts: new Map([["2027-01-03", 22]]),
  visitors: new Map([["2026-12-31", 5], ["2027-01-03", 110]]),
};

describe("front end", () => {
  it("splits Cortana's payments into the unlock and the two bumps", () => {
    expect(dayOrders(2, 49)).toEqual({ unlock: 1, bump1: 1, bump2: 0 });
    expect(dayOrders(17, 414)).toEqual({ unlock: 11, bump1: 5, bump2: 1 });
    expect(dayOrders(0, 0)).toEqual({ unlock: 0, bump1: 0, bump2: 0 });
  });

  it("is never ambiguous up to 150 payments a day without a close", () => {
    for (let u = 1; u <= 75; u++) for (let b1 = 0; b1 <= Math.min(u, 28); b1++) for (let b2 = 0; b2 <= Math.min(u, 8); b2++)
      expect(dayOrders(u + b1 + b2, u * 20 + b1 * 29 + b2 * 49, [], u)).toEqual({ unlock: u, bump1: b1, bump2: b2 });
  });

  it("takes high ticket closes out, and is blank when it can't tell", () => {
    expect(dayOrders(18, 414 + 2267, [[2267, 6800]])).toEqual({ unlock: 11, bump1: 5, bump2: 1 });
    expect(dayOrders(18, 414 + 6800, [[2267, 6800]])).toEqual({ unlock: 11, bump1: 5, bump2: 1 });
    expect(dayOrders(1, 2267, [[2267]])).toEqual({ unlock: 0, bump1: 0, bump2: 0 });
    expect(dayOrders(18, 414 + 2267)).toBeNull();
  });

  it("works out every number", () => {
    expect(frontEndStats(data, { start: "2027-01-03", end: "2027-01-03" })).toEqual({
      conversionRate: 0.1, bump1Rate: 5 / 11, bump2Rate: 0.2, sales: 11, cash: 414, aov: 414 / 11, affiliateRate: 0.5, cac: 40,
      checkoutRate: 0.5, netCpa: 40 - 414 / 11, bookRate: 0.5, ascensionRate: 0.25, netHighTicketCpa: 26,
    });
  });

  it("keeps uncounted visitor days out of the conversion rate", () => {
    const all = frontEndStats(data, { start: null, end: null });
    expect(all).toMatchObject({ conversionRate: 0.1, sales: 12, cash: 463, bump1Rate: 0.5 });
  });

  it("is blank, not short, when a day can't be read", () => {
    const odd = { ...data, days: new Map([...data.days, ["2027-01-04", { orders: 1, cash: 3000, spend: 10 }] as const]) };
    expect(frontEndStats(odd, { start: null, end: null })).toMatchObject({ sales: null, cash: null, cac: null });
    expect(frontEndStats(data, { start: "2027-01-05", end: "2027-01-05" })).toMatchObject({ conversionRate: null, sales: 0, cash: 0, aov: null, cac: null });
  });

  it("holds today back on the scorecard", () => {
    const sales = frontEndScorecardGroup(data, ["2027-01-03", "2027-01-04"], "2027-01-04").rows.find((r) => r.key === "frontEnd.sales")!;
    expect(sales.days.map((d) => d.value)).toEqual([11, null]);
    expect(sales.week.value).toBe(11);
    expect(sales.week.status).toBeNull();
  });

  it("colors the rows by target", () => {
    const rows = frontEndScorecardGroup(data, ["2027-01-03"], "2027-01-04").rows;
    const status = (k: string) => rows.find((r) => r.key === `frontEnd.${k}`)!.week.status;
    expect([status("conversionRate"), status("bump2Rate"), status("cac"), status("netCpa"), status("aov")]).toEqual(["green", "red", "green", "green", "red"]);
  });
});
