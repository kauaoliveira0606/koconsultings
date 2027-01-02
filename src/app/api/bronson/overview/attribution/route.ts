import type { NextRequest } from "next/server";
import { loadTracker } from "@/lib/affiliate-tracker";
import {
  ATTRIBUTION_START_DATE,
  attributionWaitDays,
  buildAttributionPeriods,
  computeAttributionBuckets,
} from "@/lib/attribution";
import {
  getAffiliatePortalDaily,
  getBronsonAffiliatePcn,
} from "@/lib/airtable/tables";

export const revalidate = 60;

/** Base44 only: every other tool has its own rate (user, 2027-01-01). Also the Scorecard's row. */
export const BRANDS = ["base44"];
export const FROM = ATTRIBUTION_START_DATE; // 2026-08-01

/** Tools read live from the partner sites behind /agency/affiliates, each from the week of its first deal. */
const PARTNER_TOOLS: Record<string, { from: string; source: string }> = {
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

  const partner = PARTNER_TOOLS[tool];
  if (!partner) return Response.json({ error: "Unknown tool" }, { status: 400 });
  const { events, closes, sources } = await loadTracker();
  // A partner site that didn't answer is an error, never a 0% rate.
  if (!sources.some((s) => s.ok && s.source.startsWith(partner.source))) {
    return Response.json({ error: `${partner.source} didn't answer` }, { status: 502 });
  }
  const sales = events
    .filter((e) => e.account === "ad-ventur" && e.type === "purchase" && !e.reversed)
    .map((e) => ({ date: e.date, brand: e.brand, purchases: 1 }));
  const deals = closes.filter((c) => c.account === "ad-ventur");
  const opts = { periodsFrom: partner.from, dataFloor: partner.from };
  const buckets = (granularity: "month" | "week") =>
    computeAttributionBuckets(
      buildAttributionPeriods(granularity, opts),
      sales,
      deals,
      [tool],
      partner.from,
      undefined,
      attributionWaitDays(tool)
    );
  return Response.json({ brands: [tool], month: buckets("month"), week: buckets("week") });
}
