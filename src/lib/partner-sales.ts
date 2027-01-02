/**
 * GoHighLevel sales for Aaron's commissions. The partner site says what was sold and what it
 * pays, never who closed it, so each sale goes to the rep who logged it on the Affiliate PCN.
 * Pure math.
 */
export type PartnerSale = { date: string; brand: string; cash: number };
export type LoggedDeal = { date: string; brand: string; rep: string };

const DAY_MS = 86_400_000;
const daysApart = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS;

/** Same tool, logged the same day or a day either side; same-day matches go first. A sale nobody logged has no rep. */
export function assignPartnerSales(sales: PartnerSale[], deals: LoggedDeal[]): (PartnerSale & { rep: string | null })[] {
  const out = sales.map((s) => ({ ...s, rep: null as string | null }));
  const open = new Set(deals);
  for (const gap of [0, 1]) {
    for (const sale of out) {
      if (sale.rep !== null) continue;
      const deal = [...open].find((d) => d.brand === sale.brand && daysApart(d.date, sale.date) === gap);
      if (!deal) continue;
      sale.rep = deal.rep;
      open.delete(deal);
    }
  }
  return out;
}
