import {
  getBronsonAffiliateEod,
  getBronsonAffiliatePcn,
  getBronsonEodCloser,
  getLeads,
  getMarketingDailyMetrics,
} from "@/lib/airtable/tables";
import { closedDeals } from "@/lib/closed-people";
import { buildLeadSourceLookup } from "@/lib/airtable/lead-source-lookup";
import { BRONSON_PACING_ROWS, buildPacing } from "@/lib/weekly-scorecard";
import { getGoals } from "@/lib/goals";

export const revalidate = 60;

export async function GET() {
  const [marketing, leads, eod, closer, goals, pcn] = await Promise.all([
    getMarketingDailyMetrics(),
    getLeads(),
    getBronsonAffiliateEod(),
    getBronsonEodCloser(),
    getGoals(),
    getBronsonAffiliatePcn(),
  ]);
  return Response.json(
    buildPacing(marketing, leads, eod, closer, goals, new Date(), BRONSON_PACING_ROWS, { deals: closedDeals(pcn, buildLeadSourceLookup(leads)), tagged: true })
  );
}
