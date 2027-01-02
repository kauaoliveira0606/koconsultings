/** What Aaron's sales team costs per day: 10% of attributed affiliate cash (user, 2027-01-01: "always 10%, attributed cash only"), and the closer's and setter's cut of high ticket. Pure math. */
import type { DailyOfferRow } from "./agency";
import { AFFILIATE_COMMISSION_RATE } from "./affiliate-payouts";

/**
 * His reps' own portal links only worked from Dec 14, so no sale before it carries a rep.
 * They were paid on all of it (Dec 7 to 13: 10% of $7,050 = $705). After that, a sale with
 * no rep is one nobody closed.
 */
export const AARON_REP_LINKS_FROM = "2026-12-14";

/** One sale the partner site tracked, or a day's worth of them. */
export type AttributedSale = { date: string; rep: string | null; brand: string; cash: number };

/** Attributed cash a rep earns on, per day. */
export function commissionableByDay(sales: AttributedSale[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of sales) {
    const earns = s.rep !== null || (s.brand === "base44" && s.date < AARON_REP_LINKS_FROM);
    if (earns) out.set(s.date, (out.get(s.date) ?? 0) + s.cash);
  }
  return out;
}

/**
 * Puts the payout on the rows. The portal doesn't say which traffic a sale came from, so a
 * month's commission is split like the month's logged affiliate cash. `highTicketRate` is the
 * month's real share of high ticket cash (lower when deals had no setter).
 */
export function withAaronCommission(rows: DailyOfferRow[], attributed: Map<string, number>, highTicketRate: (month: string) => number): DailyOfferRow[] {
  const logged = new Map<string, { paid: number; total: number }>();
  for (const r of rows) {
    const m = logged.get(r.date.slice(0, 7)) ?? { paid: 0, total: 0 };
    m.paid += r.ltCashPaid;
    m.total += r.ltCashPaid + r.ltCashOrganic;
    logged.set(r.date.slice(0, 7), m);
  }
  const known = new Set(rows.map((r) => r.date));
  // A sale can land on a day nothing was logged; its commission still counts.
  const extra = [...attributed.keys()].filter((d) => !known.has(d)).map((date): DailyOfferRow => ({ date, ltCashPaid: 0, ltCashOrganic: 0, htCashPaid: 0, htCashOrganic: 0, adSpend: 0, expenses: 0 }));
  return [...rows, ...extra].map((r) => {
    const month = logged.get(r.date.slice(0, 7));
    const share = month?.total ? month.paid / month.total : 0;
    const affiliate = (attributed.get(r.date) ?? 0) * AFFILIATE_COMMISSION_RATE;
    const rate = highTicketRate(r.date.slice(0, 7));
    const highTicketPayout = { paid: r.htCashPaid * rate, organic: r.htCashOrganic * rate };
    return { ...r, highTicketPayout, salesTeamPayout: { paid: affiliate * share + highTicketPayout.paid, organic: affiliate * (1 - share) + highTicketPayout.organic } };
  });
}
