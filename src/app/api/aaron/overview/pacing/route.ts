import {
  getAaronAffiliateEod,
  getAaronAffiliatePcn,
  getAaronEodCloserScorecard,
  getAaronLeads,
  getAaronMarketingDailyMetrics,
} from "@/lib/airtable/tables-aaron";
import { closedDeals } from "@/lib/closed-people";
import { AARON_PACING_ROWS, buildPacing } from "@/lib/weekly-scorecard";
import { getAaronGoals } from "@/lib/goals-aaron";
import { getScorecardEdits } from "@/lib/airtable/scorecard-plans";
import { withTargets } from "@/lib/scorecard-targets";

export const revalidate = 60;

export async function GET() {
  const [marketing, leads, eod, closer, goals, pcn] = await Promise.all([
    getAaronMarketingDailyMetrics(),
    getAaronLeads(),
    getAaronAffiliateEod(),
    getAaronEodCloserScorecard(),
    Promise.all([getAaronGoals(), getScorecardEdits("aaron")]).then(([g, e]) => withTargets(g, e.targets)),
    getAaronAffiliatePcn(),
  ]);
  return Response.json(
    buildPacing(marketing, leads, eod, closer, goals, new Date(), AARON_PACING_ROWS, { deals: closedDeals(pcn), tagged: false })
  );
}
