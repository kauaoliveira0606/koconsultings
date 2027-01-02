/** Aaron's day by day money, with every cost on it. The Agency page, its calendar, Payouts and his P&L all read these, so they always agree. */
import { withAaronCommission } from "@/lib/aaron-commission";
import { isPaidDeal, isSelfCheckout, payout } from "@/lib/affiliate-payouts";
import { buildDailyOfferRows, withDealFees, type DailyOfferRow } from "@/lib/agency";
import { COMMISSIONS_OFFERS, getCommissions } from "@/lib/airtable/commissions";
import { AARON_BASE_ID, getAaronAffiliatePcn, getAaronMarketingDailyMetrics } from "@/lib/airtable/tables-aaron";
import { DEAL_FEE_RATES } from "@/lib/deal-fee-rates";
import { getFinancedHighTicketCashByDay } from "@/lib/deal-fees";
import { getAaronPaidLeads } from "@/lib/ghl-connection";
import { highTicketCommissionRate } from "@/lib/high-ticket-commission";
import { withRefunds } from "@/lib/refund-split";

/** Affiliate deals with no rep on the PCN, whether the buyer came from paid traffic, and what each paid. */
export async function getAaronSelfCheckout(): Promise<{ date: string; cash: number; paid: boolean }[]> {
  const deals = (await getAaronAffiliatePcn()).filter((d) => d.date && isSelfCheckout(d.repName));
  if (!deals.length) return [];
  const paid = await getAaronPaidLeads().catch((e) => {
    console.error("Aaron paid leads", e);
    return new Set<string>();
  });
  return deals.map((d) => ({ date: d.date!, cash: payout({ ...d, software: d.brand }), paid: isPaidDeal(d, paid) }));
}

/** `billsByMonth`: the monthly bills, for the pages that split them. */
export async function getAaronRows(billsByMonth?: Map<string, number>): Promise<DailyOfferRow[]> {
  const [marketing, financed, self, { highTicketDeals }] = await Promise.all([
    getAaronMarketingDailyMetrics(),
    getFinancedHighTicketCashByDay(AARON_BASE_ID),
    getAaronSelfCheckout(),
    getCommissions(COMMISSIONS_OFFERS.aaron, { start: null, end: null }),
  ]);
  const selfByDay = new Map<string, { paid: number; organic: number }>();
  for (const d of self) {
    const day = selfByDay.get(d.date) ?? { paid: 0, organic: 0 };
    day[d.paid ? "paid" : "organic"] += d.cash;
    selfByDay.set(d.date, day);
  }
  const rate = (month: string) => highTicketCommissionRate(highTicketDeals.filter((d) => d.date?.startsWith(month)));
  const rows = withAaronCommission(buildDailyOfferRows(marketing, billsByMonth), selfByDay, rate);
  return withRefunds(withDealFees(rows, financed, DEAL_FEE_RATES.aaron), marketing);
}
