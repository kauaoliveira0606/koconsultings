import type { NextRequest } from "next/server";
import { parseRangeFromRequest } from "@/lib/api-range";
import { addDaysToDateString, easternDateString, isDateInRange } from "@/lib/date-range";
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
  reimbursementsByMonth,
  withBaselineExpenses,
} from "@/lib/airtable/expenses";
import {
  AGENCY_DATA_START,
  buildDailyOfferRows,
  withAttributedLowTicket,
  withBronsonActualCommissions,
  withDealFees,
  sumCash,
  sumAdSpend,
  sumExpenses,
  sumSalesTeamPayout,
  sumFees,
  sumRefunds,
  profit,
  bronsonAgencyProfit,
  bronsonSplitBreakdown,
  splitAgencyProfit,
  splitBreakdown,
  AARON_DEAL,
  ANDY_DEAL,
  type ProfitSplitDeal,
  bronsonSalesManagerCut,
  type DailyOfferRow,
  paidCash,
  organicCash,
} from "@/lib/agency";
import { withRefunds } from "@/lib/refund-split";
import { DEAL_FEE_RATES } from "@/lib/deal-fee-rates";
import { getFinancedHighTicketCashByDay } from "@/lib/deal-fees";
import {
  COMMISSIONS_OFFERS,
  getCommissionsByDay,
  getPortalCashByDay,
} from "@/lib/airtable/commissions";

export const revalidate = 60;

function clientSummary(rows: DailyOfferRow[]) {
  const { paid, organic } = sumSalesTeamPayout(rows);
  const fees = sumFees(rows);
  const refunds = sumRefunds(rows);
  return {
    fees: fees.paid + fees.organic,
    refunds: refunds.paid + refunds.organic,
    cash: sumCash(rows),
    adSpend: sumAdSpend(rows),
    salesTeamPayout: paid + organic,
    expenses: sumExpenses(rows),
    profit: profit(rows),
  };
}

export async function GET(request: NextRequest) {
  const range = parseRangeFromRequest(request);

  const [
    bronsonMarketing,
    aaronMarketing,
    bronsonExpenses,
    aaronExpenses,
    bronsonCommissions,
    bronsonPortalCash,
    bronsonFinanced,
    aaronFinanced,
  ] = await Promise.all([
    getBronsonMarketingDailyMetrics(),
    getAaronMarketingDailyMetrics(),
    listExpenses(EXPENSE_TABLES.bronson),
    listExpenses(EXPENSE_TABLES.aaron),
    getCommissionsByDay(COMMISSIONS_OFFERS.bronson),
    getPortalCashByDay(COMMISSIONS_OFFERS.bronson),
    getFinancedHighTicketCashByDay(BRONSON_BASE_ID),
    getFinancedHighTicketCashByDay(AARON_BASE_ID),
  ]);

  // Everything — cash, ad spend, Paid/Organic splits — comes straight from
  // each offer's Marketing Daily Metrics table, per the client. No EOD
  // Closer / Affiliate EOD blending here (unlike each offer's own
  // /overview/metrics route, which does blend those in for a more complete
  // real-time picture).
  // Bronson's sales team payout is the actual commission from its Commissions
  // tab, not a cash estimate. All of it shows; only the paid-traffic part comes
  // off the profit split.
  const bronsonEffectiveExpenses = effectiveExpenses(EXPENSE_TABLES.bronson, bronsonExpenses);
  // Months with no bills entered count the $1K baseline (user 2026-12-17).
  const baselineFrom = AGENCY_DATA_START.slice(0, 7);
  const bronsonBills = expensesByMonth(withBaselineExpenses(bronsonEffectiveExpenses, baselineFrom));
  const aaronBills = expensesByMonth(
    withBaselineExpenses(effectiveExpenses(EXPENSE_TABLES.aaron, aaronExpenses), baselineFrom)
  );
  // Bronson's low ticket cash is TRUE cash (what the affiliate portal tracked
  // and pays), not what was logged on the form.
  // Processing and financing fees on high ticket cash come off both clients' profit.
  const bronsonAllRows = withRefunds(withDealFees(
    withAttributedLowTicket(
      withBronsonActualCommissions(
        buildDailyOfferRows(bronsonMarketing, bronsonBills),
        bronsonCommissions.paidByDay,
        bronsonCommissions.organicByDay
      ),
      bronsonPortalCash
    ),
    bronsonFinanced,
    DEAL_FEE_RATES.bronson
  ), bronsonMarketing);
  // Aaron (user 2026-12-16): 70% of paid profit, 30% of organic profit, for all
  // of his history. Logged cash from his Marketing Daily Metrics form; the sales
  // team payout is the usual cash-based commission (10%/20% LT, 15% HT).
  // Bills are split 50/50 on their own, outside the 70/30 (AARON_DEAL.expenseShare).
  const aaronAllRows = withDealFees(buildDailyOfferRows(aaronMarketing, aaronBills), aaronFinanced, DEAL_FEE_RATES.aaron);
  // Andy (user 2026-12-16): 7.5% organic, 7.5% paid doubling to 15% in a month
  // over $100K paid cash. His data was deleted in Oct 2026 and isn't connected
  // yet, so his rows are empty and his card shows $0 until it is.
  const andyAllRows: DailyOfferRow[] = [];
  // Aval is no longer a client and is left out of the Agency rollup entirely.

  // Bills the agency owner paid on his own card, booked on the 1st like every
  // expense. Bronson sends these back in full, on top of the profit split.
  let bronsonReimbursement = 0;
  for (const [month, total] of reimbursementsByMonth(bronsonEffectiveExpenses)) {
    const date = `${month}-01`;
    if (date >= AGENCY_DATA_START && isDateInRange(date, range)) bronsonReimbursement += total;
  }

  const bronsonRows = bronsonAllRows.filter((r) => isDateInRange(r.date, range));
  const aaronRows = aaronAllRows.filter((r) => isDateInRange(r.date, range));
  const andyRows = andyAllRows.filter((r) => isDateInRange(r.date, range));

  // Personal Profit = Agency Profit minus the sales manager's 5% cut, which
  // comes out of the agency owner's own split (Bronson only, and only
  // through September 2026: there is no sales manager after that).
  const withPersonal = <T extends { agencyProfit: number }>(c: T, salesManagerCut: number) => ({
    ...c,
    salesManagerCut,
    personalProfit: c.agencyProfit - salesManagerCut,
  });
  const bronson = withPersonal(
    { ...clientSummary(bronsonRows), agencyProfit: bronsonAgencyProfit(bronsonRows) },
    bronsonSalesManagerCut(bronsonRows)
  );
  const aaron = withPersonal(
    { ...clientSummary(aaronRows), agencyProfit: splitAgencyProfit(aaronRows, AARON_DEAL, aaronAllRows) },
    0
  );
  const andy = withPersonal(
    { ...clientSummary(andyRows), agencyProfit: splitAgencyProfit(andyRows, ANDY_DEAL, andyAllRows) },
    0
  );

  const clients = { bronson, aaron, andy };
  const list = Object.values(clients);
  const total = (k: keyof typeof bronson) => list.reduce((t, c) => t + c[k], 0);
  const totalCashCollected = total("cash");
  const totalAdSpend = total("adSpend");
  const totalProfit = total("profit");
  const totalExpenses = total("expenses");
  const totalSalesTeamPayout = total("salesTeamPayout");
  const totalFees = total("fees");
  const totalRefunds = total("refunds");
  const totalAgencyProfit = total("agencyProfit");
  const salesManagerCut = total("salesManagerCut");
  const myProfit = total("personalProfit");

  const byDayMap = new Map<string, { cash: number; adSpend: number }>();
  for (const rows of [bronsonRows, aaronRows, andyRows]) {
    for (const r of rows) {
      const cash = paidCash(r) + organicCash(r);
      const existing = byDayMap.get(r.date) ?? { cash: 0, adSpend: 0 };
      existing.cash += cash;
      existing.adSpend += r.adSpend;
      byDayMap.set(r.date, existing);
    }
  }
  const byDay = Array.from(byDayMap.entries())
    .map(([date, v]) => ({ date, ...v }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // This month's pace, whatever range is picked: completed days only. Today
  // never counts, and yesterday waits until both offers' forms are in, same
  // as the Scorecard's pacing. Bills are booked once a month, so they come
  // off the projection as they are instead of being scaled up.
  const today = easternDateString();
  const yesterday = addDaysToDateString(today, -1);
  const formsIn = [bronsonMarketing, aaronMarketing].every((rows) => rows.some((r) => r.date === yesterday));
  const through = formsIn ? yesterday : addDaysToDateString(yesterday, -1);
  const monthStart = `${today.slice(0, 7)}-01`;
  const [year, month] = today.split("-").map(Number);
  const daysTotal = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const daysElapsed = through >= monthStart ? Number(through.slice(8, 10)) : 0;
  const inMonth = (r: DailyOfferRow) => r.date >= monthStart && r.date <= through;
  let pacing = null;
  if (daysElapsed > 0) {
    const scale = daysTotal / daysElapsed;
    const bronsonMonth = bronsonAllRows.filter(inMonth);
    const aaronMonth = aaronAllRows.filter(inMonth);
    const andyMonth = andyAllRows.filter(inMonth);
    // Same rules as the split, on the month projected at the daily rate so far.
    const paceSplit = (rows: DailyOfferRow[], deal: ProfitSplitDeal) => {
      const b = splitBreakdown(rows, deal);
      const paid = b.paidProfit * scale;
      const organic = b.organicNet * scale;
      const share = paid < 0 ? deal.organicRate * (organic + paid) : deal.paidRate(b.paidCash * scale) * paid + deal.organicRate * organic;
      // Bills land once a month, so they come off as they are, not scaled.
      return share - b.expenseCost;
    };
    const split = bronsonSplitBreakdown(bronsonMonth);
    const bills = sumExpenses(bronsonMonth);
    const paidProfit = split.paidProfit * scale;
    const organicNet = split.organicNet * scale;
    // Same rule as the split: a losing paid month comes off organic before the 20%.
    // Bills land once a month and are split 50/50 on their own, not scaled.
    const bronsonShare =
      (paidProfit < 0 ? 0.2 * (organicNet + paidProfit) : 0.5 * paidProfit + 0.2 * organicNet) - 0.5 * bills;
    const aaronShare = paceSplit(aaronMonth, AARON_DEAL);
    const andyShare = paceSplit(andyMonth, ANDY_DEAL);
    const cashToDate = sumCash(bronsonMonth) + sumCash(aaronMonth) + sumCash(andyMonth);
    pacing = {
      monthStart,
      through,
      daysElapsed,
      daysTotal,
      cashToDate,
      cash: cashToDate * scale,
      myProfitToDate:
        bronsonAgencyProfit(bronsonMonth) + splitAgencyProfit(aaronMonth, AARON_DEAL) + splitAgencyProfit(andyMonth, ANDY_DEAL),
      bronsonShare,
      aaronShare,
      andyShare,
      myProfit: bronsonShare + aaronShare + andyShare,
    };
  }

  return Response.json({
    pacing,
    totalCashCollected,
    totalAdSpend,
    totalProfit,
    totalSalesTeamPayout,
    totalExpenses,
    totalFees,
    totalRefunds,
    totalAgencyProfit,
    salesManagerCut,
    myProfit,
    bronsonReimbursement,
    bronsonTotalOwed: bronson.agencyProfit + bronsonReimbursement,
    bronsonSplit: bronsonSplitBreakdown(bronsonRows),
    splits: {
      aaron: splitBreakdown(aaronRows, AARON_DEAL, aaronAllRows),
      andy: splitBreakdown(andyRows, ANDY_DEAL, andyAllRows),
    },
    andyConnected: andyAllRows.length > 0,
    blendedRoas: totalAdSpend > 0 ? totalCashCollected / totalAdSpend : null,
    clients,
    byDay,
  });
}
