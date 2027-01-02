import { affiliateCommissionIn, getAaronRows } from "@/lib/aaron-rows";
import type { DailyOfferRow } from "@/lib/agency";
import { COMMISSIONS_OFFERS, getCommissions } from "@/lib/airtable/commissions";
import type { MarketingDailyMetricRow } from "@/lib/airtable/tables";
import { addDaysToDateString, easternDateString, isDateInRange, type ResolvedRange } from "@/lib/date-range";
import { DEAL_FEE_RATES } from "@/lib/deal-fee-rates";
import { dealFees, getFinancedHighTicketCashByDay } from "@/lib/deal-fees";
import { highTicketCommissionRate } from "@/lib/high-ticket-commission";
import { PAYMENT_PLAN_OFFERS } from "@/lib/payment-plans";

/** What comes off paid cash before Net ROAS, for each finished day of a week and for the week itself. */
export type NetCosts = { byDay: Map<string, number>; week: number | null };

/** All-time inputs, read once per request however many days and weeks are built from them. */
type Inputs = { financed: Map<string, number>; aaronRows: DailyOfferRow[] };

/**
 * Fees and sales commissions on paid cash in a range: the same numbers the
 * Overview's Net ROAS takes off (api/{offer}/overview/metrics), so the two match.
 */
async function paidCosts(offer: "bronson" | "aaron", marketing: MarketingDailyMetricRow[], { financed, aaronRows }: Inputs, range: ResolvedRange): Promise<number> {
  const rows = marketing.filter((r) => isDateInRange(r.date, range));
  const total = (pick: (r: MarketingDailyMetricRow) => number | null | undefined) => rows.reduce((n, r) => n + (pick(r) ?? 0), 0);
  const { highTicketDeals, lowTicket } = await getCommissions(COMMISSIONS_OFFERS[offer], range, false);
  const financedCash = [...financed].reduce((n, [date, cash]) => n + (isDateInRange(date, range) ? cash : 0), 0);
  const frontEnd = total((r) => r.frontEndCash);
  const addOnPaid = total((r) => r.addOnCashPaid);
  const highTicketPaid = total((r) => r.cashCollectedHighTicketPaid);
  const whop = offer === "bronson"
    ? {
        whopCash: total((r) => r.bronsonAiCash) + addOnPaid + total((r) => r.addOnCashOrganic) - frontEnd,
        whopCashPaid: total((r) => r.bronsonAiCashPaid) + addOnPaid - frontEnd,
      }
    : {};
  const fees = dealFees(
    {
      cashHighTicket: total((r) => r.cashCollectedHighTicket),
      cashHighTicketPaid: highTicketPaid,
      vipCash: total((r) => r.vipCashPaid) + total((r) => r.vipCashOrganic),
      vipCashPaid: total((r) => r.vipCashPaid),
      lowTicketCash: frontEnd,
      financedCash,
      ...whop,
    },
    DEAL_FEE_RATES[offer],
  );
  const paidDeals = offer === "bronson" ? highTicketDeals.filter((d) => d.leadSource === "paid") : [];
  const affiliate = offer === "bronson"
    ? lowTicket.reduce((n, r) => n + r.paidCommission, 0)
    : affiliateCommissionIn(aaronRows, range).paid;
  return fees.paidFees + affiliate + highTicketPaid * highTicketCommissionRate(paidDeals.length ? paidDeals : highTicketDeals);
}

/**
 * Any week's costs, given its Sunday. Today is left out, like everywhere on
 * the scorecard. `weekOnly` skips the single days (the 8 week history).
 */
export function netCostsLoader(offer: "bronson" | "aaron", marketing: MarketingDailyMetricRow[]) {
  let inputs: Promise<Inputs> | null = null;
  const loadInputs = async (): Promise<Inputs> => {
    const [financed, aaronRows] = await Promise.all([
      getFinancedHighTicketCashByDay(PAYMENT_PLAN_OFFERS[offer].baseId),
      offer === "aaron" ? getAaronRows() : [],
    ]);
    return { financed, aaronRows };
  };
  return async (weekStart: string, weekOnly: boolean): Promise<NetCosts> => {
    const today = easternDateString();
    const days = Array.from({ length: 7 }, (_, i) => addDaysToDateString(weekStart, i)).filter((d) => d < today);
    if (!days.length) return { byDay: new Map(), week: null };
    try {
      const loaded = await (inputs ??= loadInputs());
      const cost = (start: string, end: string) => paidCosts(offer, marketing, loaded, { start, end });
      const [week, perDay] = await Promise.all([
        cost(days[0], days[days.length - 1]),
        weekOnly ? [] : Promise.all(days.map((d) => cost(d, d))),
      ]);
      return { byDay: new Map(perDay.map((c, i) => [days[i], c])), week };
    } catch (err) {
      // The rest of the scorecard still shows; only the Net ROAS row is blank.
      console.error(`Net ROAS costs (${offer})`, err);
      return { byDay: new Map(), week: null };
    }
  };
}
