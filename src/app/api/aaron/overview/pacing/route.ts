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

export const revalidate = 60;

export async function GET() {
  const [marketing, leads, eod, closer, goals, pcn] = await Promise.all([
    getAaronMarketingDailyMetrics(),
    getAaronLeads(),
    getAaronAffiliateEod(),
    getAaronEodCloserScorecard(),
    getAaronGoals(),
    getAaronAffiliatePcn(),
  ]);
  return Response.json(
    buildPacing(marketing, leads, eod, closer, goals, new Date(), AARON_PACING_ROWS, { deals: closedDeals(pcn), tagged: false })
  );
}
