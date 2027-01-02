import type { NextRequest } from "next/server";
import { parseRangeFromRequest } from "@/lib/api-range";
import { isDateInRange, toEasternDateOnly } from "@/lib/date-range";
import { BRONSON_BASE44_FROM, base44CallsTracked } from "@/lib/bronson-funnel";
import { connectionTotals } from "@/lib/connection-rate";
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

  // The rate only counts US leads, the ones GHL can call. Close rates keep every lead
  // reached, since a deal can be closed abroad too.
  const all = connectionTotals(ghlDays.all, range);
  const usa = connectionTotals(ghlDays.usa, range);
  const rate = (optIns: number, connected: number) => ({ optIns, connected, rate: safeDivide(connected, optIns || null) });
  // Before Dec 15 the stored calls carry no phone number, so those days count every lead.
  // Before Dec 31 nobody had bought, so every paid opt-in is a regular one.
  const paidOptIns = rate(optInsPaid + usa.paidOptIns.optIns, connectedPaid + usa.paidOptIns.connected);
  const paid = rate(optInsPaid + usa.paid.optIns, connectedPaid + usa.paid.connected);
  const organic = rate(optInsOrganic + usa.organic.optIns, connectedOrganic + usa.organic.connected);
  const reachedPaid = connectedPaid + all.paid.connected;
  const reachedOrganic = connectedOrganic + all.organic.connected;

  // Close rate by source: individual people closed (one buyer of three tools is
  // one) ÷ the leads reached live, both sides on the lead's own opt-in tag.
  const deals = closedDeals(pcn, buildLeadSourceLookup(leads)).filter((d) => inTracked(d.date));
  const closedPaid = peopleCount(deals.filter((d) => d.source === "Paid"));
  const closedOrganic = peopleCount(deals.filter((d) => d.source === "Organic"));

  return Response.json({
    trackingStart: CONNECTION_TRACKING_START,
    /** Low ticket buyers, by the day they bought. All paid. */
    buyers: usa.buyers,
    /** Paid opt-ins who didn't buy. */
    paidOptIns,
    /** `reached` is every lead with a 1+ min call, any country: the close rate's base. */
    paid: { ...paid, reached: reachedPaid, peopleClosed: closedPaid, closeRate: safeDivide(closedPaid, reachedPaid || null) },
    organic: { ...organic, reached: reachedOrganic, peopleClosed: closedOrganic, closeRate: safeDivide(closedOrganic, reachedOrganic || null) },
  });
}
