import type { NextRequest } from "next/server";
import {
  BRONSON_BASE_ID,
  getMarketingDailyMetrics as getBronsonMarketingDailyMetrics,
} from "@/lib/airtable/tables";
import { AARON_BASE_ID, getAaronMarketingDailyMetrics } from "@/lib/airtable/tables-aaron";
import {
  EXPENSE_TABLES,
  effectiveExpenses,
  expensesByMonth,
  listExpenses,
  withBaselineExpenses,
} from "@/lib/airtable/expenses";
import {
  AGENCY_DATA_START,
  buildDailyOfferRows,
  withAttributedLowTicket,
  withBronsonActualCommissions,
  withDealFees,
  cash,
  bronsonAgencyProfitByDay,
  splitAgencyProfitByDay,
  AARON_DEAL,
  bronsonSalesManagerCutByDay,
  type DailyOfferRow,
} from "@/lib/agency";
import { withRefunds } from "@/lib/refund-split";
import { DEAL_FEE_RATES } from "@/lib/deal-fee-rates";
import { getFinancedHighTicketCashByDay } from "@/lib/deal-fees";
import {
  COMMISSIONS_OFFERS,
  getPaidCommissionsByDay,
  getPortalCashByDay,
} from "@/lib/airtable/commissions";

export const revalidate = 60;

function cashByDay(rows: DailyOfferRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of rows) map.set(r.date, cash(r));
  return map;
}

/**
 * Evergreen day-by-day breakdown, independent of the page's global date
 * range picker — always browsable by calendar month, same UX as each
 * offer's own Cash Calendar section.
 */
export async function GET(request: NextRequest) {
  const month = request.nextUrl.searchParams.get("month");
  if (!month) {
    return Response.json({ error: "month query param (YYYY-MM) is required" }, { status: 400 });
  }

  const [
    bronsonMarketing,
    aaronMarketing,
    bronsonExpenses,
    aaronExpenses,
    bronsonPaidCommissions,
    bronsonPortalCash,
    bronsonFinanced,
    aaronFinanced,
  ] = await Promise.all([
    getBronsonMarketingDailyMetrics(),
    getAaronMarketingDailyMetrics(),
    listExpenses(EXPENSE_TABLES.bronson),
    listExpenses(EXPENSE_TABLES.aaron),
    getPaidCommissionsByDay(COMMISSIONS_OFFERS.bronson),
    getPortalCashByDay(COMMISSIONS_OFFERS.bronson),
    getFinancedHighTicketCashByDay(BRONSON_BASE_ID),
    getFinancedHighTicketCashByDay(AARON_BASE_ID),
  ]);

  // Everything comes straight from each offer's Marketing Daily Metrics
  // table, per the client — no EOD Closer / Affiliate EOD blending.
  // Bronson's low ticket is true (portal-attributed) cash, not the logged
  // figure — same as the metrics route.
  const bronsonRows = withRefunds(withDealFees(
    withAttributedLowTicket(
      withBronsonActualCommissions(
        buildDailyOfferRows(
          bronsonMarketing,
          expensesByMonth(
            withBaselineExpenses(effectiveExpenses(EXPENSE_TABLES.bronson, bronsonExpenses), AGENCY_DATA_START.slice(0, 7))
          )
        ),
        bronsonPaidCommissions
      ),
      bronsonPortalCash
    ),
    bronsonFinanced,
    DEAL_FEE_RATES.bronson
  ), bronsonMarketing);
  // Aaron: 70% paid / 30% organic profit, logged cash (same as the metrics route).
  // Andy has no data connected yet; Aval is no longer a client.
  // Bills ($1K baseline for months with none entered) split 50/50, outside the 70/30.
  const aaronBills = expensesByMonth(
    withBaselineExpenses(effectiveExpenses(EXPENSE_TABLES.aaron, aaronExpenses), AGENCY_DATA_START.slice(0, 7))
  );
  const aaronRows = withDealFees(buildDailyOfferRows(aaronMarketing, aaronBills), aaronFinanced, DEAL_FEE_RATES.aaron);

  const bronsonAgencyByDay = bronsonAgencyProfitByDay(bronsonRows);
  const aaronAgencyByDay = splitAgencyProfitByDay(aaronRows, AARON_DEAL);
  const bronsonCashByDay = cashByDay(bronsonRows);
  const aaronCashByDay = cashByDay(aaronRows);
  // Sales manager's 5% cut, Bronson only (no cut on Aval), same
  // rule as the top-level stat cards and By Client table, applied per day.
  const bronsonManagerCutByDay = bronsonSalesManagerCutByDay(bronsonRows);

  const dates = new Set<string>(
    [...bronsonRows, ...aaronRows].map((r) => r.date).filter((d) => d.startsWith(month))
  );

  const byDay: Record<
    string,
    {
      agencyProfit: number;
      totalCash: number;
      myProfit: number;
      byClient: { bronson: number; aaron: number; andy: number };
    }
  > = {};

  let monthAgencyProfit = 0;
  let monthTotalCash = 0;
  let monthSalesManagerCut = 0;

  for (const date of dates) {
    const bronsonAgency = bronsonAgencyByDay.get(date) ?? 0;
    const aaronAgency = aaronAgencyByDay.get(date) ?? 0;
    const agencyProfit = bronsonAgency + aaronAgency;
    const totalCash = (bronsonCashByDay.get(date) ?? 0) + (aaronCashByDay.get(date) ?? 0);
    const bronsonManagerCut = bronsonManagerCutByDay.get(date) ?? 0;
    const salesManagerCut = bronsonManagerCut;
    const myProfit = agencyProfit - salesManagerCut;
    // Per-client figures are personal profit — each client's agency share
    // minus the sales manager's cut on it — so B + A = myProfit.
    const byClient = {
      bronson: bronsonAgency - bronsonManagerCut,
      aaron: aaronAgency,
      andy: 0,
    };

    byDay[date] = { agencyProfit, totalCash, myProfit, byClient };
    monthAgencyProfit += agencyProfit;
    monthTotalCash += totalCash;
    monthSalesManagerCut += salesManagerCut;
  }

  return Response.json({
    byDay,
    monthTotal: {
      agencyProfit: monthAgencyProfit,
      totalCash: monthTotalCash,
      myProfit: monthAgencyProfit - monthSalesManagerCut,
    },
  });
}
