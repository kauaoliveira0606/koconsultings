/** Bronson's cash between two Eastern dates: Post Call Notes, Affiliate PCN, Follow Up Payment, and low ticket from Cortana. */
import { payout } from "@/lib/affiliate-payouts";
import { sumSourceForRange, type LiveCashResponse } from "@/lib/airtable/live-cash";
import { BRONSON_LIVE_CASH_SOURCES as S } from "@/lib/airtable/live-cash-sources";
import { getBronsonAffiliateDeals } from "@/lib/airtable/tables";
import { getFrontEndData } from "@/lib/front-end";
import { FRONT_END_FROM, frontEndStats } from "@/lib/front-end-metrics";

export async function bronsonCash(from: string, to: string): Promise<Omit<LiveCashResponse, "date" | "fetchedAt">> {
  const [postCallNotes, followUpPayments, { deals }, frontEnd] = await Promise.all([
    sumSourceForRange(S.postCallNotes, from, to),
    sumSourceForRange(S.followUpPayments, from, to),
    getBronsonAffiliateDeals(),
    getFrontEndData().then(
      (d) => frontEndStats(d, { start: from, end: to }),
      (e) => {
        console.error("Low ticket cash", e);
        return null;
      },
    ),
  ]);
  const sold = deals
    .filter((d) => d.date && d.date >= from && d.date <= to)
    .map((d) => ({ cash: d.date! >= FRONT_END_FROM ? payout(d) : (d.cpaCash ?? 0), at: d.createdTime }))
    .filter((d) => d.cash > 0);
  const affiliatePcn = {
    cash: sold.reduce((n, d) => n + d.cash, 0),
    entries: sold.length,
    lastEntryAt: sold.map((d) => d.at).sort().at(-1) ?? null,
  };
  const lowTicket = { cash: frontEnd?.cash ?? null, entries: frontEnd?.sales ?? null };
  return {
    total: postCallNotes.cash + affiliatePcn.cash + followUpPayments.cash + (lowTicket.cash ?? 0),
    lowTicket,
    postCallNotes,
    affiliatePcn,
    followUpPayments,
  };
}
