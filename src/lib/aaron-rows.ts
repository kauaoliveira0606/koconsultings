/** Aaron's day by day money, with every cost on it. The Overview's net cash, the Agency page, its calendar, Payouts and his P&L all read these, so they always agree. */
import { commissionableByDay, withAaronCommission } from "@/lib/aaron-commission";
import { buildDailyOfferRows, withDealFees, type DailyOfferRow } from "@/lib/agency";
import { COMMISSIONS_OFFERS, getAttributedSales, getCommissions } from "@/lib/airtable/commissions";
import { AARON_BASE_ID, getAaronMarketingDailyMetrics } from "@/lib/airtable/tables-aaron";
import { isDateInRange, type ResolvedRange } from "@/lib/date-range";
import { DEAL_FEE_RATES } from "@/lib/deal-fee-rates";
import { getFinancedHighTicketCashByDay } from "@/lib/deal-fees";
import { highTicketCommissionRate } from "@/lib/high-ticket-commission";
import { withRefunds } from "@/lib/refund-split";

/** `billsByMonth`: the monthly bills, for the pages that split them. */
export async function getAaronRows(billsByMonth?: Map<string, number>): Promise<DailyOfferRow[]> {
  const [marketing, financed, sales, { highTicketDeals }] = await Promise.all([
    getAaronMarketingDailyMetrics(),
    getFinancedHighTicketCashByDay(AARON_BASE_ID),
    getAttributedSales(COMMISSIONS_OFFERS.aaron),
    getCommissions(COMMISSIONS_OFFERS.aaron, { start: null, end: null }),
  ]);
  const rate = (month: string) => highTicketCommissionRate(highTicketDeals.filter((d) => d.date?.startsWith(month)));
  const rows = withAaronCommission(buildDailyOfferRows(marketing, billsByMonth), commissionableByDay(sales), rate);
  return withRefunds(withDealFees(rows, financed, DEAL_FEE_RATES.aaron), marketing);
}

/** Affiliate commission in a range, and the part of it from paid traffic. */
export async function getAaronAffiliateCommission(range: ResolvedRange): Promise<{ total: number; paid: number }> {
  return affiliateCommissionIn(await getAaronRows(), range);
}

/** Same, from rows already loaded. */
export function affiliateCommissionIn(all: DailyOfferRow[], range: ResolvedRange): { total: number; paid: number } {
  const rows = all.filter((r) => isDateInRange(r.date, range));
  const paid = rows.reduce((n, r) => n + r.salesTeamPayout!.paid - r.highTicketPayout!.paid, 0);
  const organic = rows.reduce((n, r) => n + r.salesTeamPayout!.organic - r.highTicketPayout!.organic, 0);
  return { total: paid + organic, paid };
}
