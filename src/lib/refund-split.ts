type Row = {
  date: string | null;
  refundDollars: number | null;
  chargebackDollars: number | null;
};
type CashDay = { date: string; paid: number; organic: number };

/**
 * Refunds + chargebacks in a range, split by traffic. The daily form doesn't say which
 * traffic a refund came from, so each one is split like that month's cash: a month that
 * was 70% paid puts 70% of its refunds on paid. A month with no cash puts them on paid.
 */
export function splitRefunds(rows: Row[], cash: CashDay[], inRange: (date: string) => boolean): { paid: number; organic: number } {
  const months = new Map<string, { paid: number; organic: number }>();
  for (const c of cash) {
    const m = months.get(c.date.slice(0, 7)) ?? { paid: 0, organic: 0 };
    m.paid += c.paid;
    m.organic += c.organic;
    months.set(c.date.slice(0, 7), m);
  }
  const out = { paid: 0, organic: 0 };
  for (const r of rows) {
    if (!r.date || !inRange(r.date)) continue;
    const amount = (r.refundDollars ?? 0) + (r.chargebackDollars ?? 0);
    const m = months.get(r.date.slice(0, 7));
    const total = m ? m.paid + m.organic : 0;
    const organic = m && total > 0 ? amount * (m.organic / total) : 0;
    out.organic += organic;
    out.paid += amount - organic;
  }
  return out;
}
