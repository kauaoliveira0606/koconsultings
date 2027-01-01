import {
  getBronsonAffiliateEod,
  getBronsonAffiliatePcn,
  getBronsonEodCloser,
  getLeads,
  getMarketingDailyMetrics,
} from "@/lib/airtable/tables";
import { getCortanaDays } from "@/lib/cortana-data";
import { closedDeals } from "@/lib/closed-people";
import { buildLeadSourceLookup } from "@/lib/airtable/lead-source-lookup";
import { BRONSON_PACING_ROWS, buildPacing } from "@/lib/weekly-scorecard";
import { getGoals } from "@/lib/goals";

export const revalidate = 60;

export async function GET() {
  const [marketing, leads, eod, closer, goals, pcn, leadsByDay] = await Promise.all([
    getMarketingDailyMetrics(),
    getLeads(),
    getBronsonAffiliateEod(),
    getBronsonEodCloser(),
    getGoals(),
    getBronsonAffiliatePcn(),
    getCortanaDays(),
  ]);
  return Response.json(
    buildPacing(marketing, leads, eod, closer, goals, new Date(), BRONSON_PACING_ROWS, { deals: closedDeals(pcn, buildLeadSourceLookup(leads)), tagged: true }, leadsByDay)
  );
}
