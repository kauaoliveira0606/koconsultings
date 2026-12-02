import {
  buildAttributionPeriods,
  computeAttributionBuckets,
} from "@/lib/attribution";
import {
  getAaronAffiliatePcn,
  getAaronAffiliatePortalDaily,
} from "@/lib/airtable/tables-aaron";

export const revalidate = 60;

export const BRANDS = ["base44"];
// SetterHQ's first portal event is 2026-11-28 (affiliate created 2026-11-22),
// so attribution counts from then. Collector: n8n mihK7DL5Ihs0seTw.
const PERIODS_FROM = "2026-11-28";
export const DATA_FLOOR = "2026-11-28";

export async function GET() {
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
