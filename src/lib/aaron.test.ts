import { describe, expect, it } from "vitest";
import { commissionableByDay, withAaronCommission } from "./aaron-commission";
import { aaronPcnSoftware, payout } from "./affiliate-payouts";
import { AARON_DEAL, buildDailyOfferRows, splitAgencyProfit, sumSalesTeamPayout } from "./agency";
import { frontEndStats, type FrontEndData } from "./front-end-metrics";
import { orderCashByDay, ordersByDay, playbookBuyers } from "./low-ticket-orders";
import { assignPartnerSales } from "./partner-sales";
import { withRefunds } from "./refund-split";
import { aaronColumns, cortanaFields } from "./scorecard-sync";

const day = (date: string, o = {}) => ({
  date, cashCollectedLowTicket: null, cashCollectedLowTicketPaid: 1000, cashCollectedLowTicketOrganic: 500, cashCollectedHighTicket: null,
  cashCollectedHighTicketPaid: 2000, cashCollectedHighTicketOrganic: null, adSpendMeta: 100, ...o,
});

describe("Aaron's numbers", () => {
  it("reads the tool off the PCN, and a blank $130 deal as GoHighLevel", () => {
    expect(aaronPcnSoftware({ "Which affiliate?": "GoHighLevel" }, 130)).toBe("GoHighLevel");
    expect(aaronPcnSoftware({}, 130)).toBe("GoHighLevel");
    expect(aaronPcnSoftware({}, 225)).toBe("Base44");
    expect(aaronPcnSoftware({ "Which affiliate?": "LLC (NWRA)" }, 130)).toBe("LLC (NWRA)");
    expect(payout({ software: "Base44", plan: "Yearly", cpaCash: 1 })).toBe(275);
  });
  it("pays 10% of attributed cash only, on any day, and the real high ticket rate", () => {
    // $1,500 logged ($1,000 of it paid), $900 attributed: $90, two thirds of it on paid traffic.
    const rows = withAaronCommission(buildDailyOfferRows([day("2026-12-26")]), new Map([["2026-12-26", 600], ["2026-12-27", 300]]), () => 0.1);
    const payout = sumSalesTeamPayout(rows);
    expect(payout.paid).toBeCloseTo(60 + 200);
    expect(payout.organic).toBeCloseTo(30);
  });
  it("earns on a sale with no rep only before the reps' links worked", () => {
    const sale = (date: string, rep: string | null, brand = "base44") => ({ date, rep, brand, cash: 225 });
    expect([...commissionableByDay([sale("2026-12-08", null), sale("2026-12-20", null), sale("2026-12-20", "Ewan"), sale("2026-12-08", null, "gohighlevel")])]).toEqual([["2026-12-08", 225], ["2026-12-20", 225]]);
  });
  it("gives each GoHighLevel sale to the rep who logged it (Dec 28 to Jan 1)", () => {
    const sale = (date: string) => ({ date, brand: "gohighlevel", cash: 130 });
    const deal = (date: string, brand = "gohighlevel") => ({ date, brand, rep: "Ewan" });
    const out = assignPartnerSales(
      ["2026-12-28", "2026-12-28", "2026-12-29", "2026-12-29", "2026-12-29", "2026-12-30", "2027-01-01"].map(sale),
      [deal("2026-12-28"), deal("2026-12-29"), deal("2026-12-29"), deal("2026-12-30"), deal("2027-01-01"), deal("2026-12-30", "base44")],
    );
    expect(out.filter((s) => s.rep === "Ewan").length).toBe(5);
    expect(out.filter((s) => s.rep === null).length).toBe(2);
  });
  it("waits out Shopify's trial, and keeps the rep the site names", () => {
    const out = assignPartnerSales(
      [{ date: "2027-01-02", brand: "shopify", cash: 90 }, { date: "2027-01-02", brand: "shopify", cash: 81, rep: "Max" }, { date: "2027-01-08", brand: "shopify", cash: 90 }],
      [{ date: "2026-12-29", brand: "shopify", rep: "Trask", cash: 81 }, { date: "2026-12-29", brand: "shopify", rep: "jeven", cash: 90 }, { date: "2027-01-08", brand: "shopify", rep: "Trask", cash: 90 }],
      () => 4,
    );
    expect(out.map((s) => s.rep)).toEqual(["jeven", "Max", null]);
  });
  it("writes to his own Scorecard columns, and a day Cortana has no leads for keeps the typed ones", () => {
    expect(aaronColumns({ "Affiliate – Cash Collected (Organic)": 130, "GoHighLevel – Signups": 1, "Shopify – Signups": 0 })).toEqual({ "Cash Collected - Low ticket": 130, "GoHighLevel – Signups": 1 });
    const source = { source: "Direct", leads: 0, spend: 0, impressions: 0, linkClicks: 0, lpViews: 0, video3s: 0, thruplays: 0, frequency: null, orders: 1, orderCash: 20 };
    expect(cortanaFields({ sources: [source], campaigns: [] }, true)).toEqual({});
  });
  it("takes refunds off the agency's 70 / 30", () => {
    const marketing = [day("2026-12-05")];
    const rows = withAaronCommission(buildDailyOfferRows(marketing), new Map(), () => 0.15);
    const refunded = withRefunds(rows, [{ date: "2026-12-05", refundDollars: 70, chargebackDollars: 0 }]);
    // $3,000 paid and $500 organic: $60 and $10 of the refund.
    expect(splitAgencyProfit(rows, AARON_DEAL) - splitAgencyProfit(refunded, AARON_DEAL)).toBeCloseTo(0.7 * 60 + 0.3 * 10);
  });
  it("counts low ticket orders product by product", () => {
    const order = (product: string, email: string, date = "2027-01-02") => ({ date, product, email, phone: null });
    const orders = [order("Playbook", "a@x.co"), order("Scripts", "a@x.co"), order("Objection Crusher", "A@x.co"), order("Playbook", "b@x.co"), order("Playbook", "b@x.co", "2027-01-03")];
    expect(orderCashByDay(orders).get("2027-01-02")).toBe(118);
    expect(playbookBuyers(orders).map((o) => o.email)).toEqual(["a@x.co", "b@x.co"]);
    const mix = ordersByDay(orders).get("2027-01-02")!;
    const data: FrontEndData = {
      days: new Map([["2027-01-02", { orders: 4, cash: 118, spend: 100, mix }]]),
      buyers: playbookBuyers(orders), affiliate: [{ date: "2027-01-02", email: "a@x.co" }], closes: [], clients: [], bookings: [],
      visitors: new Map([["2027-01-02", 50]]), checkouts: new Map([["2027-01-02", 4]]),
    };
    expect(frontEndStats(data, { start: "2027-01-02", end: "2027-01-02" })).toMatchObject({ sales: 2, cash: 118, aov: 59, cac: 50, netCpa: -9, bump1Rate: 0.5, bump2Rate: 1, conversionRate: 0.04, checkoutRate: 0.5, affiliateRate: 0.5 });
  });
});
