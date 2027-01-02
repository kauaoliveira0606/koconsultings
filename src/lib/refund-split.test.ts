import { expect, test } from "vitest";
import { bronsonAgencyProfit, profit, sumRefunds, type DailyOfferRow } from "./agency";
import { withRefunds } from "./refund-split";

const row = (date: string, paid: number, organic: number): DailyOfferRow => ({
  date, ltCashPaid: paid, ltCashOrganic: organic, htCashPaid: 0, htCashOrganic: 0, adSpend: 0, expenses: 0, salesTeamPayout: { paid: 0, organic: 0 },
});
const rows = [row("2027-01-01", 600, 200), row("2027-01-05", 100, 100)];
const refund = (date: string, refundDollars: number | null, chargebackDollars: number | null = null) => ({ date, refundDollars, chargebackDollars });

test("refunds and chargebacks are split like the whole month's cash", () => {
  expect(sumRefunds(withRefunds(rows, [refund("2027-01-05", 60, 40)]))).toEqual({ paid: 70, organic: 30 });
});

test("a refund on a day with no cash still counts, and a month with no cash goes on paid", () => {
  const out = withRefunds(rows, [refund("2027-01-03", 100), refund("2027-02-01", 20)]);
  expect(out.find((r) => r.date === "2027-01-03")?.refunds).toEqual({ paid: 70, organic: 30 });
  expect(out.find((r) => r.date === "2027-02-01")?.refunds).toEqual({ paid: 20, organic: 0 });
});

test("they come off profit and off both sides of the 50 / 20 split", () => {
  const out = withRefunds(rows, [refund("2027-01-05", 100)]);
  expect(profit(rows) - profit(out)).toBeCloseTo(100);
  expect(bronsonAgencyProfit(rows) - bronsonAgencyProfit(out)).toBeCloseTo(0.5 * 70 + 0.2 * 30);
});
