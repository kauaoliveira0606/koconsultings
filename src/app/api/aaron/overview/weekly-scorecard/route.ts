import {
  getAaronAffiliateEod,
  getAaronAffiliatePcn,
  getAaronAffiliatePortalDaily,
  getAaronConnectedCalls,
  getAaronEodCloserScorecard,
  getAaronLeads,
  getAaronMarketingDailyMetrics,
  getAaronSpeedToLead,
} from "@/lib/airtable/tables-aaron";
import { getAaronFrontEndData } from "@/lib/aaron-front-end";
import { isBase44Close } from "@/lib/bronson-funnel";
import { closedDeals } from "@/lib/closed-people";
import { AARON_SCORECARD_LAYOUT, buildWeeklyScorecard } from "@/lib/weekly-scorecard";
import { aaronScorecardInputs, matchCalledContact } from "@/lib/aaron-funnel";
import { easternDateString } from "@/lib/date-range";
import { applyWorkingHours, dedupeByPhone } from "@/lib/sales-team-metrics";
import { getAaronGoals } from "@/lib/goals-aaron";
import { AARON_FRONT_END_METRICS, frontEndScorecardGroup } from "@/lib/front-end-metrics";
import { AARON_CONNECTION_FROM, getGhlConnection } from "@/lib/ghl-connection";
import { BRANDS, DATA_FLOOR } from "../attribution/route";
import { netCostsLoader } from "@/lib/net-roas";
import { weeklyScorecardRoute, type NetRoasMode } from "@/lib/weekly-scorecard-route";

export const revalidate = 60;

/** Reads everything once; the returned function builds any week from it. */
async function loadScorecard() {
  const [marketing, leads, eod, closer, goals, pcn, connected, portal, webinar, speed] = await Promise.all([
    getAaronMarketingDailyMetrics(),
    getAaronLeads(),
    getAaronAffiliateEod(),
    getAaronEodCloserScorecard(),
    getAaronGoals(),
    getAaronAffiliatePcn(),
    getAaronConnectedCalls(),
    getAaronAffiliatePortalDaily(),
    // Masterclass Calendly bookings and WebinarJam registrants by source, for Cost Per
    // Call and the paid / organic booking and show rows. Blank if they can't be read.
    aaronScorecardInputs(easternDateString()).catch((err) => {
      console.error("Aaron bookings", err);
      return undefined;
    }),
    getAaronSpeedToLead().catch((err) => {
      console.error("Aaron speed to lead", err);
      return [];
    }),
  ]);
  const connectionByDay = await getGhlConnection("aaron").catch((err) => {
    console.error("Aaron GHL connection rate", err);
    return undefined;
  });
  const frontEnd = await getAaronFrontEndData().catch((err) => {
    console.error("Aaron front end scorecard rows", err);
    return null;
  });
  const netCosts = netCostsLoader("aaron", marketing);
  return async (weekStart: string | null, netRoas: NetRoasMode) => {
    const payload = await buildWeeklyScorecard(marketing, leads, eod, closer, weekStart, new Date(), goals, {
      layout: AARON_SCORECARD_LAYOUT,
      netCosts: netRoas === "off" ? undefined : (sunday) => netCosts(sunday, netRoas === "week"),
      pcn: pcn.filter((r) => isBase44Close({ software: r.brand })),
      connected,
      closes: { deals: closedDeals(pcn), tagged: false },
      speedToLead: applyWorkingHours(dedupeByPhone(speed)),
      connectionTrackingStart: AARON_CONNECTION_FROM,
      connectionByDay,
      bookings: webinar && matchCalledContact(webinar.bookings, connected),
      registrants: webinar?.registrants,
      attribution: { portal, pcn, brands: BRANDS, dataFloor: DATA_FLOOR, daily: true },
    });
    if (frontEnd) payload.groups.splice(1, 0, frontEndScorecardGroup(frontEnd, payload.dayDates, undefined, AARON_FRONT_END_METRICS));
    return payload;
  };
}

export const GET = weeklyScorecardRoute("aaron", loadScorecard);
