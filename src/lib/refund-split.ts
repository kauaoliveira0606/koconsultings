import { AGENCY_DATA_START, organicCash, paidCash, type DailyOfferRow } from "./agency";

type RefundRow = {
  date: string | null;
  refundDollars: number | null;
  chargebackDollars: number | null;
};

/**
 * Puts each day's refunds + chargebacks on its row, split by traffic. The daily form
 * doesn't say which traffic a refund came from, so each one is split like that month's
 * cash: a month that was 70% paid puts 70% of its refunds on paid. A month with no cash
 * puts them on paid. They come off the profit and the agency split, Bronson and Aaron (user, 2027-01-01).
 */
export function withRefunds(rows: DailyOfferRow[], marketing: RefundRow[]): DailyOfferRow[] {
  const months = new Map<string, { paid: number; organic: number }>();
  for (const r of rows) {
    const m = months.get(r.date.slice(0, 7)) ?? { paid: 0, organic: 0 };
    m.paid += paidCash(r);
    m.organic += organicCash(r);
    months.set(r.date.slice(0, 7), m);
  }
  const byDate = new Map(rows.map((r) => [r.date, r]));
  for (const { date, refundDollars, chargebackDollars } of marketing) {
    const amount = (refundDollars ?? 0) + (chargebackDollars ?? 0);
    if (!date || date < AGENCY_DATA_START || !amount) continue;
    const m = months.get(date.slice(0, 7));
    const total = m ? m.paid + m.organic : 0;
    const organic = m && total > 0 ? amount * (m.organic / total) : 0;
    const row = byDate.get(date) ?? { date, ltCashPaid: 0, ltCashOrganic: 0, htCashPaid: 0, htCashOrganic: 0, adSpend: 0, expenses: 0, salesTeamPayout: { paid: 0, organic: 0 } };
    byDate.set(date, {
      ...row,
      refunds: { paid: (row.refunds?.paid ?? 0) + amount - organic, organic: (row.refunds?.organic ?? 0) + organic },
    });
  }
  return [...byDate.values()];
}
