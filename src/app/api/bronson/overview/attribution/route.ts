import type { NextRequest } from "next/server";
import {
  ATTRIBUTION_START_DATE,
  buildAttributionPeriods,
  computeAttributionBuckets,
} from "@/lib/attribution";
import {
  getAffiliatePortalDaily,
  getBronsonAffiliatePcn,
} from "@/lib/airtable/tables";
import { partnerAttribution, type PartnerTools } from "@/lib/partner-attribution";

export const revalidate = 60;

/** Base44 only: every other tool has its own rate (user, 2027-01-01). Also the Scorecard's row. */
export const BRANDS = ["base44"];
export const FROM = ATTRIBUTION_START_DATE; // 2026-08-01

/** Tools read live from the partner sites behind /agency/affiliates, each from the week of its first deal. */
const PARTNER_TOOLS: PartnerTools = {
  shopify: { from: "2026-12-21", source: "Affiliate Consulting" },
  gohighlevel: { from: "2026-12-21", source: "Launch Partners" },
};

/** ?tool=shopify | gohighlevel for those two; Base44 without it. */
export async function GET(request: NextRequest) {
  const tool = request.nextUrl.searchParams.get("tool") ?? "base44";
  if (tool === "base44") {
    const [portalDaily, pcn] = await Promise.all([getAffiliatePortalDaily(), getBronsonAffiliatePcn()]);
    const opts = { periodsFrom: FROM, dataFloor: FROM };
    return Response.json({
      brands: BRANDS,
      month: computeAttributionBuckets(buildAttributionPeriods("month", opts), portalDaily, pcn, BRANDS, FROM),
      week: computeAttributionBuckets(buildAttributionPeriods("week", opts), portalDaily, pcn, BRANDS, FROM),
    });
  }

  return partnerAttribution(tool, PARTNER_TOOLS, "ad-ventur");
}
