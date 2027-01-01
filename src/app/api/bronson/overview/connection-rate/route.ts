import type { NextRequest } from "next/server";
import { parseRangeFromRequest } from "@/lib/api-range";
import { isDateInRange, toEasternDateOnly } from "@/lib/date-range";
import { BRONSON_BASE44_FROM, base44CallsTracked } from "@/lib/bronson-funnel";
import { connectionTotals, splitKnown } from "@/lib/connection-rate";
import { getGhlConnection } from "@/lib/ghl-connection";
import { getLeads, getConnectedCalls, getBronsonAffiliatePcn } from "@/lib/airtable/tables";
import { closedDeals, peopleCount } from "@/lib/closed-people";
import { buildLeadSourceLookup, isPaidSource, isOrganicSource } from "@/lib/airtable/lead-source-lookup";
import { safeDivide } from "@/lib/metrics";

export const revalidate = 60;

/**
 * First Eastern day the "Base44 Paid" / "Base44 Organic" GHL tags were being
 * applied to new opt-ins. Pickups are matched to Paid/Organic by that tag, so
 * anything before this date has opt-ins but no way to attribute a pickup —
 * counting those days would only drag both rates toward 0%.
 */
export const CONNECTION_TRACKING_START = "2026-09-20";

/** GHL itself since Base44 came back (Dec 15); the stored calls over the Leads table before that. */
export async function GET(request: NextRequest) {
  const range = parseRangeFromRequest(request);
  const inTracked = (date: string | null) =>
    !!date && base44CallsTracked(date) && isDateInRange(date, range);

  const beforeGhl = (date: string | null) => inTracked(date) && date! < BRONSON_BASE44_FROM;

  const [ghlDays, leads, connected, pcn] = await Promise.all([
    getGhlConnection(),
    getLeads(),
    getConnectedCalls(),
    getBronsonAffiliatePcn(),
  ]);

  let optInsPaid = 0;
  let optInsOrganic = 0;
  for (const l of leads) {
    const d = toEasternDateOnly(l.createdAt);
    if (!beforeGhl(d)) continue;
    if (isPaidSource(l.source)) optInsPaid += 1;
    else if (isOrganicSource(l.source)) optInsOrganic += 1;
  }

  // One row per lead per day, so a row count is a distinct-lead-per-day count.
  let connectedPaid = 0;
  let connectedOrganic = 0;
  for (const c of connected) {
    if (!beforeGhl(c.date)) continue;
    if (isPaidSource(c.source)) connectedPaid += 1;
    else if (isOrganicSource(c.source)) connectedOrganic += 1;
  }

  const ghl = connectionTotals(ghlDays, range);
  // The total also has the days GHL can't split into paid and organic.
  const allOptIns = optInsPaid + optInsOrganic + (ghl.total.optIns ?? 0);
  const allConnected = connectedPaid + connectedOrganic + (ghl.total.connected ?? 0);
  optInsPaid += ghl.paid.optIns ?? 0;
  optInsOrganic += ghl.organic.optIns ?? 0;
  connectedPaid += ghl.paid.connected ?? 0;
  connectedOrganic += ghl.organic.connected ?? 0;

  // Close rate by source: individual people closed (one buyer of three tools is
  // one) ÷ the leads reached live, both sides on the lead's own opt-in tag.
  const deals = closedDeals(pcn, buildLeadSourceLookup(leads)).filter((d) => inTracked(d.date) && splitKnown(d.date!));
  const closedPaid = peopleCount(deals.filter((d) => d.source === "Paid"));
  const closedOrganic = peopleCount(deals.filter((d) => d.source === "Organic"));

  return Response.json({
    trackingStart: CONNECTION_TRACKING_START,
    total: { optIns: allOptIns, connected: allConnected, rate: safeDivide(allConnected, allOptIns || null) },
    paid: {
      optIns: optInsPaid,
      connected: connectedPaid,
      rate: safeDivide(connectedPaid, optInsPaid || null),
      peopleClosed: closedPaid,
      closeRate: safeDivide(closedPaid, connectedPaid || null),
    },
    organic: {
      optIns: optInsOrganic,
      connected: connectedOrganic,
      rate: safeDivide(connectedOrganic, optInsOrganic || null),
      peopleClosed: closedOrganic,
      closeRate: safeDivide(closedOrganic, connectedOrganic || null),
    },
  });
}
