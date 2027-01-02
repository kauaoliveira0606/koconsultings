import { describe, expect, it } from "vitest";
import { affiliateDay, bronsonLoggedCash, isSelfCheckout, paidFromPcn, payout, shopifyPayout, type PcnDeal } from "./affiliate-payouts";

const deal = (o: Partial<PcnDeal>): PcnDeal => ({ id: Math.random().toString(), date: "2026-12-31", repName: null, leadName: null, leadEmail: "a@x.com", leadPhone: null, software: null, plan: "Monthly", cpaCash: null, ...o });

describe("affiliate payouts", () => {
  it("knows Shopify's payout from the phone number", () => {
    const cases: [string, number | null][] = [
      ["718-555-0100", 90], ["+1 (787) 555-0100", 90], ["+44 7400 123456", 90], ["+1 604 555 0100", 81], ["647 555 0100", 81],
      ["+61 412 345 678", 67.5], ["+31 6 12345678", 45], ["+353 85 123 4567", 45], ["+64 21 123 4567", 36], ["+351 912 345 678", 36],
      ["+971 50 123 4567", 27], ["+91 98765 43210", 22.5], ["+852 9123 4567", 18], ["+55 11 91234 5678", 9], ["+1 809 555 0100", 9],
      ["+1 876 555 0100", null], ["+234 803 123 4567", null], ["123", null], ["", null],
    ];
    for (const [phone, rate] of cases) expect([phone, shopifyPayout(phone)]).toEqual([phone, rate]);
  });

  it("uses the set rates over what was typed, and the PCN's amount where there is none", () => {
    expect(payout(deal({ software: "GoHighLevel", cpaCash: 13 }))).toBe(120);
    expect(payout(deal({ software: "GoHighLevel", cpaCash: 13 }), "aaron")).toBe(130);
    expect([bronsonLoggedCash("GoHighLevel", 130), bronsonLoggedCash("GoHighLevel", null), bronsonLoggedCash("Base44", 130)]).toEqual([120, null, 130]);
    expect(payout(deal({ software: "Base44", cpaCash: 222 }))).toBe(225);
    expect(payout(deal({ software: "Base44", plan: "Yearly (Base = Builder)" }))).toBe(275);
    expect(payout(deal({ software: "Constant Contact" }))).toBe(200);
    expect(payout(deal({ software: "Shopify", leadPhone: "+1 604 555 0100", cpaCash: 90 }))).toBe(81);
    expect(payout(deal({ software: "Shopify", cpaCash: 45 }))).toBe(45);
    expect(payout(deal({ software: "Wix (Domain Only)", cpaCash: 75 }))).toBe(75);
  });

  it("pays LLC, Business Banking and Constant Contact from the PCN, both forms' names", () => {
    expect(["NWRA LLC", "LLC (NWRA)", "Business Banking (revolut)", "Revolut (Business Banking)", "Constant Contact"].every(paidFromPcn)).toBe(true);
    expect(["Base44", "GoHighLevel", "Shopify", "Wix (Domain Only)", null].some(paidFromPcn)).toBe(false);
  });

  it("leaves self checkout deals out of commission", () => {
    expect([null, " ", "Self Checkout", "self-checkout"].map(isSelfCheckout)).toEqual([true, true, true, true]);
    expect(["Max", "Selfridge"].map(isSelfCheckout)).toEqual([false, false]);
  });

  it("splits a day into paid and organic, people and tools", () => {
    const pcn = [
      deal({ software: "Base44", leadEmail: "P@x.com" }),
      deal({ software: "GoHighLevel", leadEmail: "p@x.com" }),
      deal({ software: "Constant Contact", leadEmail: "typo", leadPhone: "(555) 123-4567" }),
      deal({ software: "Wix (Domain Only)", leadEmail: "o@x.com", cpaCash: 75 }),
      deal({ software: "NWRA LLC", leadEmail: "o@x.com", cpaCash: 50 }),
      deal({ software: "Base44", date: "2027-01-01" }),
    ];
    const { live, typed } = affiliateDay(pcn, "2026-12-31", new Set(["p@x.com", "5551234567"]));
    expect(live).toMatchObject({
      "Affiliate – Sales (Paid)": 3, "Affiliate – Cash Collected (Paid)": 545, "Affiliate – Sales (Organic)": 2, "Affiliate – People Sold (Organic)": 1, "Affiliate – Cash Collected (Organic)": 125,
      "Base44 – Signups": 1, "Base44 – Total Cash": 225, "Wix Domain – Total Cash": 75, "Shopify – Signups": 0,
    });
    expect(typed).toEqual({ "LLC – Signups": 1, "LLC – Total Cash": 50, "Business Banking – Signups": null, "Business Banking – Total Cash": null });
  });
});
