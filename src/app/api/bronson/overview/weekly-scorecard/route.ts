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
import { netCostsLoader } from "@/lib/net-roas";
import { weeklyScorecardRoute, type NetRoasMode } from "@/lib/weekly-scorecard-route";

export const revalidate = 60;

/** Reads everything once; the returned function builds any week from it. */
async function loadScorecard() {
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
  const leadsByDay = await getCortanaDays();
  const connectionByDay = await getGhlConnection().catch((err) => {
    console.error("GHL connection rate", err);
    return undefined;
  });
  const frontEnd = await getFrontEndData().catch((err) => {
    console.error("Front end scorecard rows", err);
    return null;
  });
  const netCosts = netCostsLoader("bronson", marketing);
  return async (weekStart: string | null, netRoas: NetRoasMode) => {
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
      netCosts: netRoas === "off" ? undefined : (sunday) => netCosts(sunday, netRoas === "week"),
      leadsByDay,
      connectionByDay,
    });
    if (frontEnd) payload.groups.splice(1, 0, frontEndScorecardGroup(frontEnd, payload.dayDates));
    return payload;
  };
}

export const GET = weeklyScorecardRoute("bronson", loadScorecard);
