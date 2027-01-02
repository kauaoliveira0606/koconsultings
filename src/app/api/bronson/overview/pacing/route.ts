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
import { getScorecardEdits } from "@/lib/airtable/scorecard-plans";
import { withTargets } from "@/lib/scorecard-targets";

export const revalidate = 60;

export async function GET() {
  const [marketing, leads, eod, closer, goals, pcn, leadsByDay] = await Promise.all([
    getMarketingDailyMetrics(),
    getLeads(),
    getBronsonAffiliateEod(),
    getBronsonEodCloser(),
    Promise.all([getGoals(), getScorecardEdits("bronson")]).then(([g, e]) => withTargets(g, e.targets)),
    getBronsonAffiliatePcn(),
    getCortanaDays(),
  ]);
  return Response.json(
    buildPacing(marketing, leads, eod, closer, goals, new Date(), BRONSON_PACING_ROWS, { deals: closedDeals(pcn, buildLeadSourceLookup(leads)), tagged: true }, leadsByDay)
  );
}
