import type { NextRequest } from "next/server";
import { parseRangeFromRequest } from "@/lib/api-range";
import { isDateInRange, toEasternDateOnly } from "@/lib/date-range";
import { getAaronLeads, getAaronConnectedCalls, getAaronMarketingDailyMetrics } from "@/lib/airtable/tables-aaron";
import { isPaidSource, isOrganicSource } from "@/lib/airtable/lead-source-lookup";
import { safeDivide, sum } from "@/lib/metrics";

export const revalidate = 60;

/**
 * First Eastern day the "paid" / "organic" GHL tags were being applied to new
 * opt-ins. Pickups are matched to Paid/Organic by that tag, so anything before
 * this date has opt-ins but no way to attribute a pickup — counting those days
 * would only drag both rates toward 0%.
 */
export const CONNECTION_TRACKING_START = "2026-09-21";

export async function GET(request: NextRequest) {
  const range = parseRangeFromRequest(request);
  const inTracked = (date: string | null) =>
    !!date && date >= CONNECTION_TRACKING_START && isDateInRange(date, range);

  const [leads, connected, marketing] = await Promise.all([
    getAaronLeads(),
    getAaronConnectedCalls(),
    getAaronMarketingDailyMetrics(),
  ]);

  let optInsPaid = 0;
  let optInsOrganic = 0;
  for (const l of leads) {
    const d = toEasternDateOnly(l.createdAt);
    if (!inTracked(d)) continue;
    if (isPaidSource(l.source)) optInsPaid += 1;
    else if (isOrganicSource(l.source)) optInsOrganic += 1;
  }

  // Days the Leads table has nothing for fall back to the Scorecard's typed
  // Leads (Paid/Organic), so hand-entered opt-ins still count.
  const tableDays = new Set<string>();
  for (const l of leads) {
    const d = toEasternDateOnly(l.createdAt);
    if (d) tableDays.add(d);
  }
  for (const r of marketing) {
    if (!r.date || tableDays.has(r.date) || !inTracked(r.date)) continue;
    optInsPaid += r.optInsPaid ?? 0;
    optInsOrganic += r.optInsOrganic ?? 0;
  }

  // One row per lead per day, so a row count is a distinct-lead-per-day count.
  let connectedPaid = 0;
  let connectedOrganic = 0;
  for (const c of connected) {
    if (!inTracked(c.date)) continue;
    if (isPaidSource(c.source)) connectedPaid += 1;
    else if (isOrganicSource(c.source)) connectedOrganic += 1;
  }

  // Close rate by source: affiliate sales from the daily form ÷ the same
  // tagged leads reached live, over the same days (Scorecard definition).
  const trackedDays = marketing.filter((r) => inTracked(r.date));
  const salesPaid = sum(trackedDays.map((r) => r.salesLowTicketPaid));
  const salesOrganic = sum(trackedDays.map((r) => r.salesLowTicketOrganic));

  return Response.json({
    trackingStart: CONNECTION_TRACKING_START,
    paid: {
      optIns: optInsPaid,
      connected: connectedPaid,
      rate: safeDivide(connectedPaid, optInsPaid || null),
      sales: salesPaid,
      closeRate: safeDivide(salesPaid, connectedPaid || null),
    },
    organic: {
      optIns: optInsOrganic,
      connected: connectedOrganic,
      rate: safeDivide(connectedOrganic, optInsOrganic || null),
      sales: salesOrganic,
      closeRate: safeDivide(salesOrganic, connectedOrganic || null),
    },
  });
}
