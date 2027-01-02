import { describe, expect, it } from "vitest";
import { buildDailyOfferRows, withAttributedLowTicket, withDealFees } from "./agency";
import { DEAL_FEE_RATES } from "./deal-fee-rates";

const day = (date: string, o = {}) => ({
  date, cashCollectedLowTicket: null, cashCollectedLowTicketPaid: 100, cashCollectedLowTicketOrganic: null, cashCollectedHighTicket: null,
  cashCollectedHighTicketPaid: 1000, cashCollectedHighTicketOrganic: null, addOnCashPaid: 200, frontEndCash: 200, adSpendMeta: null, ...o,
});

describe("agency rows", () => {
  it("takes 2.5% off low ticket and high ticket, and 15% more when financed", () => {
    const rows = buildDailyOfferRows([day("2027-01-02")]);
    expect(withDealFees(rows, new Map(), DEAL_FEE_RATES.bronson)[0].fees!.paid).toBeCloseTo(30);
    expect(withDealFees(rows, new Map([["2027-01-02", 1000]]), DEAL_FEE_RATES.bronson)[0].fees!.paid).toBeCloseTo(180);
  });

  it("uses the portal's cash until December and the PCN's from January 2027", () => {
    const rows = buildDailyOfferRows([day("2026-12-20"), day("2027-01-02")]);
    const out = withAttributedLowTicket(rows, new Map([["2026-12-20", 50], ["2027-01-02", 10]]));
    expect(out.map((r) => r.ltCashPaid)).toEqual([50, 100]);
  });
});
