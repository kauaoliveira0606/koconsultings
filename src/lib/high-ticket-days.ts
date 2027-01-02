/**
 * Bronson's high ticket numbers per day, from the Post Call Notes and the Follow Up Payment
 * form instead of the Daily form, which no longer asks for them (user, 2027-01-01). Keyed by
 * Scorecard column; the plain columns are organic. Pure math; tables.ts and front-end.ts load and write.
 */
export type HighTicketEntry = {
  date: string | null;
  cash: number | null;
  revenue: number | null;
  /** A deal closed on this entry. Deposits and installments bring cash but aren't a close. */
  closed: boolean;
  /** From a paid lead. Anyone not known to be paid is organic, like the affiliate deals. */
  paid: boolean;
};

/** Bronson only: payments must be over this to count as high ticket (user, 2027-01-02). Smaller ones are self checkout products. */
export const HIGH_TICKET_OVER = 100;

const COLUMNS = {
  paid: { cash: "High ticket cash collected (Paid)", revenue: "High ticket revenue (Paid)", closed: "High Ticket Deals Closed (Paid)" },
  organic: { cash: "Cash collected (High Ticket)", revenue: "Revenue (High Ticket)", closed: "High Ticket Deals Closed" },
};

/** A typed day at or under the minimum isn't a high ticket deal: these blank it out. */
export const NO_HIGH_TICKET: Record<string, null> = Object.fromEntries(Object.values(COLUMNS).flatMap((c) => Object.values(c).map((k) => [k, null])));

/** Whether a day's typed high ticket cash is too small to be a deal. */
export function typedTooSmall(fields: Record<string, unknown>, date: string, from: string): boolean {
  const cash = [COLUMNS.paid.cash, COLUMNS.organic.cash].reduce((n, k) => n + (Number(fields[k]) || 0), 0);
  return date >= from && cash > 0 && cash <= HIGH_TICKET_OVER;
}

/** Only days with a close or a payment are in the map, so anything typed on the other days stays. */
export function highTicketDays(entries: HighTicketEntry[], from: string, over = 0): Map<string, Record<string, number>> {
  const out = new Map<string, Record<string, number>>();
  for (const e of entries) {
    const cash = Math.max(0, e.cash ?? 0);
    if (!e.date || e.date < from || (over ? cash <= over : !cash && !e.closed)) continue;
    const day = out.get(e.date) ?? Object.fromEntries(Object.values(COLUMNS).flatMap((c) => Object.values(c).map((k) => [k, 0])));
    const c = COLUMNS[e.paid ? "paid" : "organic"];
    day[c.cash] += cash;
    day[c.revenue] += Math.max(0, e.revenue ?? 0);
    day[c.closed] += e.closed ? 1 : 0;
    out.set(e.date, day);
  }
  return out;
}
