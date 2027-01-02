/** What Aaron's sales team costs per day: 10% of affiliate cash a rep closed, and the closer's and setter's cut of high ticket. Pure math. */
import type { DailyOfferRow } from "./agency";
import { AFFILIATE_COMMISSION_RATE } from "./affiliate-payouts";

/** `selfCheckout` is affiliate cash nobody closed, per day. `highTicketRate` is the month's real share of high ticket cash (lower when deals had no setter). */
export function withAaronCommission(
  rows: DailyOfferRow[],
  selfCheckout: Map<string, { paid: number; organic: number }>,
  highTicketRate: (month: string) => number,
): DailyOfferRow[] {
  return rows.map((r) => {
    const own = selfCheckout.get(r.date);
    const rate = highTicketRate(r.date.slice(0, 7));
    const side = (affiliate: number, self: number, highTicket: number) => Math.max(0, affiliate - self) * AFFILIATE_COMMISSION_RATE + highTicket * rate;
    return { ...r, highTicketPayout: { paid: r.htCashPaid * rate, organic: r.htCashOrganic * rate }, salesTeamPayout: { paid: side(r.ltCashPaid, own?.paid ?? 0, r.htCashPaid), organic: side(r.ltCashOrganic, own?.organic ?? 0, r.htCashOrganic) } };
  });
}
