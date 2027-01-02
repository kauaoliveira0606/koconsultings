/**
 * Bronson's cash between two Eastern dates: Post Call Notes, Affiliate PCN, Follow Up Payment, and low ticket
 * from Cortana, split paid / organic, plus Meta ad spend. Low ticket is always paid; anyone not known to be a paid lead is organic.
 */
import { isPaidDeal, payout } from "@/lib/affiliate-payouts";
import { sumSourceForRange, type LiveCashResponse } from "@/lib/airtable/live-cash";
import { BRONSON_LIVE_CASH_SOURCES as S } from "@/lib/airtable/live-cash-sources";
import { getBronsonAffiliateDeals } from "@/lib/airtable/tables";
import { getFrontEndData } from "@/lib/front-end";
import { FRONT_END_FROM, frontEndStats } from "@/lib/front-end-metrics";

export async function bronsonCash(from: string, to: string): Promise<Omit<LiveCashResponse, "date" | "fetchedAt">> {
  const affiliate = getBronsonAffiliateDeals();
  const [postCallNotes, followUpPayments, { deals, paid: paidLeads }, frontEnd] = await Promise.all([
    affiliate.then(({ paid }) => sumSourceForRange(S.postCallNotes, from, to, paid)),
    affiliate.then(({ paid }) => sumSourceForRange(S.followUpPayments, from, to, paid)),
    affiliate,
    getFrontEndData().then(
      (d) => {
        const days = [...d.days].filter(([day]) => day >= from && day <= to);
        return { ...frontEndStats(d, { start: from, end: to }), spend: days.length ? days.reduce((n, [, v]) => n + v.spend, 0) : null };
      },
      (e) => {
        console.error("Low ticket cash", e);
        return null;
      },
    ),
  ]);
  const sold = deals
    .filter((d) => d.date && d.date >= from && d.date <= to)
    .map((d) => ({ cash: d.date! >= FRONT_END_FROM ? payout(d) : (d.cpaCash ?? 0), at: d.createdTime, paid: isPaidDeal(d, paidLeads) }))
    .filter((d) => d.cash > 0);
  const affiliatePcn = {
    cash: sold.reduce((n, d) => n + d.cash, 0),
    paidCash: sold.reduce((n, d) => n + (d.paid ? d.cash : 0), 0),
    entries: sold.length,
    lastEntryAt: sold.map((d) => d.at).sort().at(-1) ?? null,
  };
  const lowTicket = { cash: frontEnd?.cash ?? null, entries: frontEnd?.sales ?? null };
  const logs = [postCallNotes, affiliatePcn, followUpPayments];
  const total = logs.reduce((n, s) => n + s.cash, lowTicket.cash ?? 0);
  const paid = logs.reduce((n, s) => n + (s.paidCash ?? 0), lowTicket.cash ?? 0);
  return {
    total,
    paid,
    organic: total - paid,
    adSpend: frontEnd?.spend ?? null,
    lowTicket,
    postCallNotes,
    affiliatePcn,
    followUpPayments,
  };
}
