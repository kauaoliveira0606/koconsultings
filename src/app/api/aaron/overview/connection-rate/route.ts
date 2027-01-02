import type { NextRequest } from "next/server";
import { getAaronMarketingDailyMetrics } from "@/lib/airtable/tables-aaron";
import { parseRangeFromRequest } from "@/lib/api-range";
import { connectionTotals } from "@/lib/connection-rate";
import { isDateInRange } from "@/lib/date-range";
import { AARON_CONNECTION_FROM, getGhlConnection } from "@/lib/ghl-connection";
import { organicBuyers, paidBuyers, safeDivide, sum } from "@/lib/metrics";

export const revalidate = 60;

/** Aaron's opt-ins and 1+ minute calls, straight from his GHL. */
export async function GET(request: NextRequest) {
  const range = parseRangeFromRequest(request);
  const [days, marketing] = await Promise.all([getGhlConnection("aaron"), getAaronMarketingDailyMetrics()]);
  // The rate only counts US leads, the ones GHL can call. Close rates keep every lead reached.
  const all = connectionTotals(days.all, range);
  const usa = connectionTotals(days.usa, range);
  // Individual people closed, from the daily form's paid / organic split.
  const rows = marketing.filter((r) => !!r.date && r.date >= AARON_CONNECTION_FROM && isDateInRange(r.date, range));
  const side = (key: "paid" | "organic", peopleClosed: number | null) => ({
    ...usa[key],
    reached: all[key].connected,
    peopleClosed,
    closeRate: safeDivide(peopleClosed, all[key].connected || null),
  });
  return Response.json({
    trackingStart: AARON_CONNECTION_FROM,
    /** Low ticket buyers, by the day they bought. All paid. */
    buyers: usa.buyers,
    /** Paid opt-ins who didn't buy. */
    paidOptIns: usa.paidOptIns,
    paid: side("paid", sum(rows.map(paidBuyers))),
    organic: side("organic", sum(rows.map(organicBuyers))),
  });
}
