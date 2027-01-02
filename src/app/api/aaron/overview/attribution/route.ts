import type { NextRequest } from "next/server";
import {
  buildAttributionPeriods,
  computeAttributionBuckets,
} from "@/lib/attribution";
import {
  getAaronAffiliatePcn,
  getAaronAffiliatePortalDaily,
} from "@/lib/airtable/tables-aaron";
import { partnerAttribution, type PartnerTools } from "@/lib/partner-attribution";

export const revalidate = 60;

/** Base44 only: GoHighLevel has its own rate (user, 2027-01-01). Also the Scorecard's row. */
export const BRANDS = ["base44"];
// SetterHQ's first portal event is 2026-11-28 (affiliate created 2026-11-22),
// so attribution counts from then. Collector: n8n mihK7DL5Ihs0seTw.
const PERIODS_FROM = "2026-11-28";
export const DATA_FLOOR = "2026-11-28";

/** His first GoHighLevel deal was Dec 28. */
const PARTNER_TOOLS: PartnerTools = { gohighlevel: { from: "2026-12-28", source: "Launch Partners" } };

/** ?tool=gohighlevel for that one; Base44 without it. */
export async function GET(request: NextRequest) {
  const tool = request.nextUrl.searchParams.get("tool") ?? "base44";
  if (tool !== "base44") return partnerAttribution(tool, PARTNER_TOOLS, "setterhq");
  const [portalDaily, pcn] = await Promise.all([
    getAaronAffiliatePortalDaily(),
    getAaronAffiliatePcn(),
  ]);

  const opts = { periodsFrom: PERIODS_FROM, dataFloor: DATA_FLOOR };
  return Response.json({
    brands: BRANDS,
    month: computeAttributionBuckets(buildAttributionPeriods("month", opts), portalDaily, pcn, BRANDS, DATA_FLOOR),
    week: computeAttributionBuckets(buildAttributionPeriods("week", opts), portalDaily, pcn, BRANDS, DATA_FLOOR),
  });
}
