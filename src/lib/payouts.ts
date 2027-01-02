/**
 * Admin Team "Payouts": the cash each offer collected, what comes off it, and
 * the payable share, i.e. the cash the agency's split is taken on. Built from
 * exactly the rows the Agency page uses, so the two always agree.
 */
import { getAaronRows } from "@/lib/aaron-rows";
import { BRONSON_BASE_ID, getMarketingDailyMetrics } from "@/lib/airtable/tables";
import { AVAL_BASE_ID, getAvalMarketingDailyMetrics } from "@/lib/airtable/tables-aval";
import {
  COMMISSIONS_OFFERS,
  getPaidCommissionsByDay,
  getPortalCashByDay,
} from "@/lib/airtable/commissions";
import {
  EXPENSE_TABLES,
  effectiveExpenses,
  expensesByMonth,
  listExpenses,
} from "@/lib/airtable/expenses";
import {
  bronsonAgencyProfit,
  buildDailyOfferRows,
  organicCash,
  paidCash,
  sumAdSpend,
  sumExpenses,
  sumFees,
  sumRefunds,
  sumSalesTeamPayout,
  withAttributedLowTicket,
  withAvalProfitSplit,
  withBronsonActualCommissions,
  withDealFees,
  type DailyOfferRow,
} from "@/lib/agency";
import { withRefunds } from "@/lib/refund-split";
import { DEAL_FEE_RATES, LOW_TICKET_PROCESSING_RATE } from "@/lib/deal-fee-rates";
import { getFinancedHighTicketCashByDay } from "@/lib/deal-fees";
import { isDateInRange, type ResolvedRange } from "@/lib/date-range";

export type PayoutsOffer = "bronson" | "aval" | "aaron";

/**
 * Aaron's deal (user, 2026-11-21): our share of NET PROFIT by product and traffic source.
 * Base44 (affiliate front end): 70% paid, 30% organic. High ticket: 50% paid, 30% organic.
 */
const AARON_SHARE = { affiliatePaid: 0.7, affiliateOrganic: 0.3, highTicketPaid: 0.5, highTicketOrganic: 0.3 };
/**
 * Net profit per leg, then each leg's rate. Ad spend is paid traffic only and
 * is split between the paid Base44 cash and the paid high ticket cash in
 * proportion to each one's paid cash that day (all on Base44 when neither
 * has cash). Low ticket is paid front end cash, so it goes with affiliate. Commissions and
 * fees come off the product they belong to; refunds are spread like the ad spend.
 */
function aaronAgencyShare(rows: DailyOfferRow[]): number {
  let total = 0;
  for (const r of rows) {
    for (const k of ["paid", "organic"] as const) {
      const paid = k === "paid";
      const lowTicket = paid ? (r.frontEndCash ?? 0) : 0;
      const front = (paid ? r.ltCashPaid : r.ltCashOrganic) + lowTicket;
      const highTicket = paid ? r.htCashPaid : r.htCashOrganic;
      const frontShare = front + highTicket > 0 ? front / (front + highTicket) : 1;
      const spread = (paid ? r.adSpend : 0) + (r.refunds?.[k] ?? 0);
      const highTicketPayout = r.highTicketPayout?.[k] ?? 0;
      const lowTicketFee = lowTicket * LOW_TICKET_PROCESSING_RATE;
      const frontNet = front - ((r.salesTeamPayout?.[k] ?? 0) - highTicketPayout) - lowTicketFee - spread * frontShare;
      const highTicketNet = highTicket - highTicketPayout - ((r.fees?.[k] ?? 0) - lowTicketFee) - spread * (1 - frontShare);
      total +=
        (paid ? AARON_SHARE.affiliatePaid : AARON_SHARE.affiliateOrganic) * frontNet +
        (paid ? AARON_SHARE.highTicketPaid : AARON_SHARE.highTicketOrganic) * highTicketNet;
    }
  }
  return total;
}

/** Share shown on Aval's Payouts "Our Share" card only. Nothing else uses it. */
const AVAL_PAYOUTS_SHARE = 0.35;

export type Payouts = {
  offer: PayoutsOffer;
  cashAffiliate: number;
  cashVip: number;
  /** Bronson AI subscriptions. Always 0 on Aval. */
  cashAi: number;
  /** Low ticket front end and its bumps. Bronson only. */
  cashFrontEnd: number;
  /** Templates and SOPs, no longer sold on their own. Bronson only. */
  cashAddOns: number;
  cashHighTicket: number;
  totalCash: number;
  adSpend: number;
  salesTeamPayout: number;
  /** Processing + financing fees: they come off before the share too. */
  fees: number;
  /** Refunds + chargebacks (Bronson only). */
  refunds: number;
  /** Monthly bills (Bronson only). */
  expenses: number;
  /** The cash the split is taken on, paid and organic. */
  payablePaid: number;
  payableOrganic: number;
  payableShare: number;
  /** What the split on that cash comes to. */
  agencyShare: number;
};

async function bronsonRows(): Promise<DailyOfferRow[]> {
  const offer = COMMISSIONS_OFFERS.bronson;
  const [marketing, expenses, paidCommissions, portalCash, financed] = await Promise.all([
    getMarketingDailyMetrics(),
    listExpenses(EXPENSE_TABLES.bronson),
    getPaidCommissionsByDay(offer),
    getPortalCashByDay(offer),
    getFinancedHighTicketCashByDay(BRONSON_BASE_ID),
  ]);
  return withRefunds(withDealFees(
    withAttributedLowTicket(
      withBronsonActualCommissions(
        buildDailyOfferRows(
          marketing,
          expensesByMonth(effectiveExpenses(EXPENSE_TABLES.bronson, expenses))
        ),
        paidCommissions
      ),
      portalCash
    ),
    financed,
    DEAL_FEE_RATES.bronson
  ), marketing);
}

async function avalRows(): Promise<DailyOfferRow[]> {
  const [marketing, financed] = await Promise.all([
    getAvalMarketingDailyMetrics(),
    getFinancedHighTicketCashByDay(AVAL_BASE_ID),
  ]);
  return withDealFees(
    withAvalProfitSplit(buildDailyOfferRows(marketing)),
    financed,
    DEAL_FEE_RATES.aval
  );
}

export async function getPayouts(offer: PayoutsOffer, range: ResolvedRange): Promise<Payouts> {
  const rows = (await (offer === "bronson" ? bronsonRows() : offer === "aaron" ? getAaronRows() : avalRows())).filter((r) =>
    isDateInRange(r.date, range)
  );
  const sumOf = (pick: (r: DailyOfferRow) => number) => rows.reduce((t, r) => t + pick(r), 0);
  const cashAffiliate = sumOf((r) => r.ltCashPaid + r.ltCashOrganic);
  const cashVip = sumOf((r) => (r.vipCashPaid ?? 0) + (r.vipCashOrganic ?? 0));
  const cashAi = sumOf((r) => (r.aiCashPaid ?? 0) + (r.aiCashOrganic ?? 0));
  const cashFrontEnd = sumOf((r) => r.frontEndCash ?? 0);
  const cashAddOns = sumOf((r) => (r.addOnCashPaid ?? 0) + (r.addOnCashOrganic ?? 0)) - cashFrontEnd;
  const cashHighTicket = sumOf((r) => r.htCashPaid + r.htCashOrganic);
  const adSpend = sumAdSpend(rows);
  const payout = sumSalesTeamPayout(rows);
  const fees = sumFees(rows);
  const refunds = sumRefunds(rows);
  const expenses = sumExpenses(rows);
  // Bronson: ad spend, paid commissions and bills all come off the paid side;
  // organic only loses its fees; refunds come off the side they were split to. Aval: everything comes off one pot (no bills),
  // split here by where the cash and commissions came from.
  const payablePaid =
    sumOf(paidCash) - adSpend - payout.paid - fees.paid - refunds.paid - (offer === "bronson" ? expenses : 0);
  const payableOrganic = sumOf(organicCash) - payout.organic - fees.organic - refunds.organic;
  return {
    offer,
    cashAffiliate,
    cashVip,
    cashAi,
    cashFrontEnd,
    cashAddOns,
    cashHighTicket,
    totalCash: cashAffiliate + cashVip + cashAi + cashFrontEnd + cashAddOns + cashHighTicket,
    adSpend,
    salesTeamPayout: payout.paid + payout.organic,
    fees: fees.paid + fees.organic,
    refunds: refunds.paid + refunds.organic,
    expenses: offer === "bronson" ? expenses : 0,
    payablePaid,
    payableOrganic,
    payableShare: payablePaid + payableOrganic,
    // Aval's card shows the offer's whole 35% share, by the owner's choice
    // (this section is shared with the team). The Agency page keeps its own figure.
    agencyShare:
      offer === "bronson"
        ? bronsonAgencyProfit(rows)
        : offer === "aaron"
          ? aaronAgencyShare(rows)
          : AVAL_PAYOUTS_SHARE * (payablePaid + payableOrganic),
  };
}
