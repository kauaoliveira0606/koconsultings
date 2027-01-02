/**
 * Affiliate sales whose partner site says what was sold and what it pays, but not who closed
 * it (GoHighLevel, and Shopify). Each sale goes to the rep who logged the deal on the
 * Affiliate PCN, so commission stays 10% of attributed cash. Pure math.
 */
export type PartnerSale = { date: string; brand: string; cash: number; /** The site's own rep, when it has one. */ rep?: string | null };
/** `cash` is what the deal should pay: it tells two free trials apart when they pay differently. */
export type LoggedDeal = { date: string; brand: string; rep: string; cash?: number };

const DAY_MS = 86_400_000;
const daysAfter = (sale: string, deal: string) => (Date.parse(`${sale}T00:00:00Z`) - Date.parse(`${deal}T00:00:00Z`)) / DAY_MS;

/**
 * Same tool, and the sale shows up when it should: the day the deal was logged, give or take
 * one. A tool with a free trial lands `waitDays` later, give or take three. The closest match
 * goes first. A sale nobody logged has no rep.
 */
export function assignPartnerSales(sales: PartnerSale[], deals: LoggedDeal[], waitDays: (brand: string) => number = () => 0): (PartnerSale & { rep: string | null })[] {
  const out = sales.map((s) => ({ ...s, rep: s.rep ?? null }));
  const pairs = out.flatMap((sale, s) =>
    sale.rep !== null
      ? []
      : deals.flatMap((deal, d) => {
          const wait = waitDays(sale.brand);
          const off = Math.abs(daysAfter(sale.date, deal.date) - wait);
          if (deal.brand !== sale.brand || off > (wait ? 3 : 1)) return [];
          return [{ s, d, cost: off + (wait && deal.cash !== undefined && deal.cash !== sale.cash ? 10 : 0) }];
        }),
  );
  const used = new Set<number>();
  for (const { s, d } of pairs.sort((a, b) => a.cost - b.cost)) {
    if (out[s].rep !== null || used.has(d)) continue;
    out[s].rep = deals[d].rep;
    used.add(d);
  }
  return out;
}
