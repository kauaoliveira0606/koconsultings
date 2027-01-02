import { isDateInRange, type ResolvedRange } from "@/lib/date-range";
import {
  buildDailyOfferRows,
  organicCash as organicCashOf,
  paidCash as paidCashOf,
  sumFees,
  sumSalesTeamPayout,
  withAttributedLowTicket,
  withBronsonActualCommissions,
  withDealFees,
  type DailyOfferRow,
} from "@/lib/agency";
import { BRONSON_BASE_ID, getMarketingDailyMetrics } from "@/lib/airtable/tables";
import { splitRefunds } from "@/lib/refund-split";
import { DEAL_FEE_RATES } from "@/lib/deal-fee-rates";
import { getFinancedHighTicketCashByDay } from "@/lib/deal-fees";
import {
  COMMISSIONS_OFFERS,
  getCommissionsByDay,
  getPortalCashByDay,
} from "@/lib/airtable/commissions";
import {
  EXPENSE_TABLES,
  effectiveExpenses,
  expensesByMonth,
  listExpenses,
} from "@/lib/airtable/expenses";

export type PaidPnl = {
  /** True paid cash: attributed low ticket + high ticket + webinar VIP. */
  cash: number;
  salesTeamCommission: number;
  adSpend: number;
  expenses: number;
  /** Processing + financing fees on paid high ticket cash (from October 2026). */
  fees: number;
  /** Refunds + chargebacks, split by traffic like the month's cash. */
  refunds: number;
  profit: number;
  /** True organic cash, before its high ticket fees. */
  organicCash: number;
  /** Processing + financing fees on organic high ticket cash (from October 2026). */
  organicFees: number;
  /** Affiliate + high ticket commission on organic and unmatched leads. */
  organicCommission: number;
  organicRefunds: number;
  /** Organic cash after fees, commission and refunds. */
  organicProfit: number;
  organicCashLowTicket: number;
  organicCashHighTicket: number;
  paidCashLowTicket: number;
  paidCashHighTicket: number;
  /** Webinar VIP purchases, as logged on the form. */
  paidCashVip: number;
  organicCashVip: number;
  /** Bronson AI ($97/mo): the bigger of the form and Whop per day. */
  paidCashAi: number;
  organicCashAi: number;
  /** Low ticket front end and its bumps, all paid traffic. */
  paidCashFrontEnd: number;
  /** Templates and SOPs, no longer sold on their own. */
  paidCashAddOns: number;
  organicCashAddOns: number;
  /** Low ticket as logged on the Marketing Daily Metrics form, before attribution. */
  loggedLowTicketPaid: number;
  loggedLowTicketOrganic: number;
  /** What the affiliate portal actually tracked (reversed sales taken out), every Shared ID. */
  portalLowTicketCash: number;
  /** portalLowTicketCash / logged low ticket cash; null when nothing was logged. */
  lowTicketAttributionRate: number | null;
};

/**
 * Bronson's paid-traffic P&L for a range — the base of the agency's 50%
 * profit share — plus the same for organic. Same rows and rules as the Agency page: paid cash and ad
 * spend from the Marketing Daily Metrics form, actual paid-traffic sales team
 * commissions, and the monthly bills (booked on the 1st of their month).
 *
 * Low ticket is shown as TRUE cash: the form logs what reps say they sold,
 * but the affiliate portal only pays what it tracked. The portal doesn't know
 * Paid from Organic, so each month's portal cash is split in the same
 * proportion as that month's logged paid / organic low ticket cash
 * (`withAttributedLowTicket`, shared with the Agency page). From January 2027
 * it is the Affiliate PCN at the set payouts instead.
 */
export async function getBronsonPaidPnl(range: ResolvedRange): Promise<PaidPnl> {
  const offer = COMMISSIONS_OFFERS.bronson;
  const [marketing, expenses, { paidByDay, organicByDay }, portalCashByDay, financedByDay] = await Promise.all([
    getMarketingDailyMetrics(),
    listExpenses(EXPENSE_TABLES.bronson),
    getCommissionsByDay(offer),
    getPortalCashByDay(offer),
    getFinancedHighTicketCashByDay(BRONSON_BASE_ID),
  ]);
  const loggedRows = withBronsonActualCommissions(
    buildDailyOfferRows(
      marketing,
      expensesByMonth(effectiveExpenses(EXPENSE_TABLES.bronson, expenses))
    ),
    paidByDay,
    organicByDay
  );
  const inRange = (r: DailyOfferRow) => isDateInRange(r.date, range);
  const logged = loggedRows.filter(inRange);
  // Exactly the rows the Agency page uses, so the two always agree.
  const allRows = withDealFees(
    withAttributedLowTicket(loggedRows, portalCashByDay),
    financedByDay,
    DEAL_FEE_RATES.bronson
  );
  const rows = allRows.filter(inRange);
  const refunds = splitRefunds(
    marketing,
    allRows.map((r) => ({ date: r.date, paid: paidCashOf(r), organic: organicCashOf(r) })),
    (date) => isDateInRange(date, range)
  );

  const sumOf = (list: DailyOfferRow[], pick: (r: DailyOfferRow) => number) =>
    list.reduce((t, r) => t + pick(r), 0);
  const loggedLowTicketPaid = sumOf(logged, (r) => r.ltCashPaid);
  const loggedLowTicketOrganic = sumOf(logged, (r) => r.ltCashOrganic);
  const loggedLowTicket = loggedLowTicketPaid + loggedLowTicketOrganic;

  const paidCashLowTicket = sumOf(rows, (r) => r.ltCashPaid);
  const paidCashHighTicket = sumOf(rows, (r) => r.htCashPaid);
  const organicCashLowTicket = sumOf(rows, (r) => r.ltCashOrganic);
  const organicCashHighTicket = sumOf(rows, (r) => r.htCashOrganic);
  const portalLowTicketCash = paidCashLowTicket + organicCashLowTicket;
  const lowTicketAttributionRate = loggedLowTicket > 0 ? portalLowTicketCash / loggedLowTicket : null;
  const paidCashVip = sumOf(rows, (r) => r.vipCashPaid ?? 0);
  const organicCashVip = sumOf(rows, (r) => r.vipCashOrganic ?? 0);
  const paidCashAi = sumOf(rows, (r) => r.aiCashPaid ?? 0);
  const organicCashAi = sumOf(rows, (r) => r.aiCashOrganic ?? 0);
  const paidCashFrontEnd = sumOf(rows, (r) => r.frontEndCash ?? 0);
  const paidCashAddOns = sumOf(rows, (r) => r.addOnCashPaid ?? 0) - paidCashFrontEnd;
  const organicCashAddOns = sumOf(rows, (r) => r.addOnCashOrganic ?? 0);
  const cash = paidCashLowTicket + paidCashHighTicket + paidCashVip + paidCashAi + paidCashFrontEnd + paidCashAddOns;
  const organicCash = organicCashLowTicket + organicCashHighTicket + organicCashVip + organicCashAi + organicCashAddOns;
  const { paid: salesTeamCommission, organic: organicCommission } = sumSalesTeamPayout(rows);
  const adSpend = sumOf(rows, (r) => r.adSpend);
  const expensesTotal = sumOf(rows, (r) => r.expenses);
  const { paid: fees, organic: organicFees } = sumFees(rows);
  return {
    cash,
    salesTeamCommission,
    adSpend,
    expenses: expensesTotal,
    fees,
    refunds: refunds.paid,
    profit: cash - salesTeamCommission - adSpend - expensesTotal - fees - refunds.paid,
    organicCash,
    organicFees,
    organicCommission,
    organicRefunds: refunds.organic,
    organicProfit: organicCash - organicFees - organicCommission - refunds.organic,
    organicCashLowTicket,
    organicCashHighTicket,
    paidCashLowTicket,
    paidCashHighTicket,
    paidCashVip,
    organicCashVip,
    paidCashAi,
    organicCashAi,
    paidCashFrontEnd,
    paidCashAddOns,
    organicCashAddOns,
    loggedLowTicketPaid,
    loggedLowTicketOrganic,
    portalLowTicketCash,
    lowTicketAttributionRate,
  };
}
