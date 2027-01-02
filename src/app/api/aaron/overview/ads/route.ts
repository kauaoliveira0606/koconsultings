import type { NextRequest } from "next/server";
import { getAaronMarketingDailyMetrics } from "@/lib/airtable/tables-aaron";
import { parseRangeFromRequest } from "@/lib/api-range";
import { getAaronCortanaDays } from "@/lib/cortana-data";
import { isDateInRange } from "@/lib/date-range";
import { average, safeDivide, sum } from "@/lib/metrics";
import { cortanaFields } from "@/lib/scorecard-sync";

export const revalidate = 60;

/**
 * Aaron's ad numbers, under the Airtable Scorecard's column names. When Cortana has every day
 * that spent, they are totals across all campaigns like Bronson's; a range with typed days in
 * it averages the days that have a number.
 */
export async function GET(request: NextRequest) {
  const range = parseRangeFromRequest(request);
  const rows = (await getAaronMarketingDailyMetrics()).filter((r) => isDateInRange(r.date, range));
  const cortana = await getAaronCortanaDays();
  const spent = rows.filter((r) => (r.adSpendMeta ?? 0) > 0);
  if (spent.length && spent.every((r) => cortana.has(r.date!))) {
    const days = [...cortana].filter(([d]) => isDateInRange(d, range)).map(([, d]) => d);
    return Response.json(cortanaFields({ campaigns: days.flatMap((d) => d.campaigns), sources: days.flatMap((d) => d.sources) }));
  }
  const paid = sum(rows.map((r) => r.optInsPaid));
  return Response.json({
    "Leads (Paid)": paid,
    "Leads (Organic)": sum(rows.map((r) => r.optInsOrganic)),
    "Cost per Lead (Meta)": safeDivide(sum(rows.map((r) => r.adSpendMeta)) || null, paid || null),
    Frequency: average(rows.map((r) => r.adFrequency)),
    "CPM's": average(rows.map((r) => r.cpm)),
    LCTR: average(rows.map((r) => r.linkClickThroughRate)),
    "Cost per link click": average(rows.map((r) => r.costPerLinkClick)),
    "Landing Page Connect Rate": average(rows.map((r) => r.landingPageConnectRate)),
    "Hook rate": average(rows.map((r) => r.hookRate)),
    "Hold Rate": average(rows.map((r) => r.holdRate)),
  });
}
