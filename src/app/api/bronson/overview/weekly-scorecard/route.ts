import type { NextRequest } from "next/server";
import {
  getBronsonAffiliateEod,
  getBronsonAffiliatePcn,
  getBookings,
  getBronsonEodCloser,
  getConnectedCalls,
  getLeads,
  getMarketingDailyMetrics,
  getAffiliatePortalDaily,
  getSpeedToLead,
} from "@/lib/airtable/tables";
import { closedDeals } from "@/lib/closed-people";
import { buildLeadSourceLookup } from "@/lib/airtable/lead-source-lookup";
import { BRONSON_SCORECARD_LAYOUT, buildWeeklyScorecard } from "@/lib/weekly-scorecard";
import { getGhlConnection } from "@/lib/ghl-connection";
import { getCortanaDays } from "@/lib/cortana-data";
import { getFrontEndData } from "@/lib/front-end";
import { frontEndScorecardGroup } from "@/lib/front-end-metrics";
import { getGoals } from "@/lib/goals";
import { base44CallsTracked, highTicketBookings, isBase44Close } from "@/lib/bronson-funnel";
import { applyWorkingHours, dedupeByPhone } from "@/lib/sales-team-metrics";
import { BRANDS, FROM } from "../attribution/route";
import { CONNECTION_TRACKING_START } from "../connection-rate/route";

export const revalidate = 60;

export async function GET(request: NextRequest) {
  const weekStart = request.nextUrl.searchParams.get("weekStart");
  const [marketing, leads, eod, closer, goals, pcn, connected, bookings, portal, speed] = await Promise.all([
    getMarketingDailyMetrics(),
    getLeads(),
    getBronsonAffiliateEod(),
    getBronsonEodCloser(),
    getGoals(),
    getBronsonAffiliatePcn(),
    getConnectedCalls(),
    getBookings(),
    getAffiliatePortalDaily(),
    getSpeedToLead().catch((err) => {
      console.error("Bronson speed to lead", err);
      return [];
    }),
  ]);
  const payload = await buildWeeklyScorecard(marketing, leads, eod, closer, weekStart, new Date(), goals, {
    pcn: pcn.filter(isBase44Close),
    connected,
    bookings: highTicketBookings(bookings),
    closes: { deals: closedDeals(pcn, buildLeadSourceLookup(leads)), tagged: true },
    speedToLead: applyWorkingHours(dedupeByPhone(speed)),
    connectionTracked: base44CallsTracked,
    attribution: { portal, pcn, brands: BRANDS, dataFloor: FROM },
    connectionTrackingStart: CONNECTION_TRACKING_START,
    layout: BRONSON_SCORECARD_LAYOUT,
    leadsByDay: await getCortanaDays(),
    connectionByDay: await getGhlConnection().catch((err) => {
      console.error("GHL connection rate", err);
      return undefined;
    }),
  });
  try {
    payload.groups.splice(1, 0, frontEndScorecardGroup(await getFrontEndData(), payload.dayDates));
  } catch (err) {
    console.error("Front end scorecard rows", err);
  }
  return Response.json(payload);
}
