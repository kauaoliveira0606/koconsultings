import { describe, expect, it } from "vitest";
import { withAaronCommission } from "./aaron-commission";
import { aaronPcnSoftware, payout } from "./affiliate-payouts";
import { AARON_DEAL, buildDailyOfferRows, splitAgencyProfit, sumSalesTeamPayout } from "./agency";
import { frontEndStats, type FrontEndData } from "./front-end-metrics";
import { orderCashByDay, ordersByDay, playbookBuyers } from "./low-ticket-orders";
import { withRefunds } from "./refund-split";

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
  it("pays 10% every day, nothing on self checkout, and the real high ticket rate", () => {
    const rows = withAaronCommission(buildDailyOfferRows([day("2026-12-26")]), new Map([["2026-12-26", { paid: 200, organic: 0 }]]), () => 0.1); // a Saturday
    expect(sumSalesTeamPayout(rows)).toEqual({ paid: 280, organic: 50 });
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
