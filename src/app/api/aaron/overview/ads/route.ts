import type { NextRequest } from "next/server";
import { getAaronMarketingDailyMetrics } from "@/lib/airtable/tables-aaron";
import { parseRangeFromRequest } from "@/lib/api-range";
import { isDateInRange } from "@/lib/date-range";
import { average, safeDivide, sum } from "@/lib/metrics";

export const revalidate = 60;

/** Aaron's ad numbers off the daily form, under the Airtable Scorecard's column names. Rates are the average of the days that have one. */
export async function GET(request: NextRequest) {
  const range = parseRangeFromRequest(request);
  const rows = (await getAaronMarketingDailyMetrics()).filter((r) => isDateInRange(r.date, range));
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
