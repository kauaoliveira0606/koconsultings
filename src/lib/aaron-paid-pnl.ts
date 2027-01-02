import { getAaronRows } from "@/lib/aaron-rows";
import { sumFees, sumRefunds, sumSalesTeamPayout, type DailyOfferRow } from "@/lib/agency";
import { EXPENSE_TABLES, effectiveExpenses, expensesByMonth, listExpenses } from "@/lib/airtable/expenses";
import type { PaidPnl } from "@/lib/bronson-paid-pnl";
import { isDateInRange, type ResolvedRange } from "@/lib/date-range";

/**
 * Aaron's P&L for a range, paid traffic and organic apart. Same rows as the Agency page.
 * His deal: 70% of paid profit and 30% of organic profit go to the agency; bills are split
 * 50/50 on their own, so they show but don't come off the paid profit.
 */
export async function getAaronPaidPnl(range: ResolvedRange): Promise<PaidPnl> {
  const bills = expensesByMonth(effectiveExpenses(EXPENSE_TABLES.aaron, await listExpenses(EXPENSE_TABLES.aaron)));
  const rows = (await getAaronRows(bills)).filter((r) => isDateInRange(r.date, range));
  const sum = (pick: (r: DailyOfferRow) => number) => rows.reduce((t, r) => t + pick(r), 0);
  const refunds = sumRefunds(rows);
  const fees = sumFees(rows);
  const commission = sumSalesTeamPayout(rows);
  const adSpend = sum((r) => r.adSpend);
  const paidCashLowTicket = sum((r) => r.ltCashPaid);
  const paidCashHighTicket = sum((r) => r.htCashPaid);
  const paidCashVip = sum((r) => r.vipCashPaid ?? 0);
  const paidCashFrontEnd = sum((r) => r.frontEndCash ?? 0);
  const organicCashLowTicket = sum((r) => r.ltCashOrganic);
  const organicCashHighTicket = sum((r) => r.htCashOrganic);
  const organicCashVip = sum((r) => r.vipCashOrganic ?? 0);
  const cash = paidCashLowTicket + paidCashHighTicket + paidCashVip + paidCashFrontEnd;
  const organicCash = organicCashLowTicket + organicCashHighTicket + organicCashVip;
  return {
    cash,
    salesTeamCommission: commission.paid,
    adSpend,
    expenses: sum((r) => r.expenses),
    fees: fees.paid,
    refunds: refunds.paid,
    profit: cash - commission.paid - adSpend - fees.paid - refunds.paid,
    organicCash,
    organicFees: fees.organic,
    organicCommission: commission.organic,
    organicRefunds: refunds.organic,
    organicProfit: organicCash - fees.organic - commission.organic - refunds.organic,
    organicCashLowTicket,
    organicCashHighTicket,
    paidCashLowTicket,
    paidCashHighTicket,
    paidCashVip,
    organicCashVip,
    paidCashAi: 0,
    organicCashAi: 0,
    paidCashFrontEnd,
    paidCashAddOns: 0,
    organicCashAddOns: 0,
    loggedLowTicketPaid: paidCashLowTicket,
    loggedLowTicketOrganic: organicCashLowTicket,
    portalLowTicketCash: paidCashLowTicket + organicCashLowTicket,
    lowTicketAttributionRate: null,
  };
}
