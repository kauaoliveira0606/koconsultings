/**
 * Shared math for the personal Agency rollup (/agency) — the one place
 * that intentionally combines every offer's data, to answer "what does
 * KOconsultings actually take home." Every individual offer dashboard
 * stays isolated to its own base; this is the deliberate aggregator.
 */
import { LOW_TICKET_PROCESSING_RATE, VIP_PROCESSING_RATE, WHOP_PROCESSING_RATE, type DealFeeRates } from "./deal-fee-rates";
import { sumByDate } from "./metrics";

/** Data before this date is out of scope for the agency rollup entirely, per the client. */
export const AGENCY_DATA_START = "2026-09-01";

/** Aval moved from a revenue share to a profit split on this day: sales team commissions come off before the 11.5%. */
export const AVAL_PROFIT_SPLIT_FROM = "2026-10-01";

/** Processing and financing fees on high ticket cash come off profit from this day (agreed 2026-10-07). */
export const DEAL_FEES_FROM = "2026-10-01";

/** Last day there was a sales manager; no 5% cut on anything dated after it. */
export const SALES_MANAGER_LAST_DAY = "2026-09-30";

/** Sun/Sat get the 20% affiliate commission rate; Mon–Fri get 10%. Same rule every offer already uses. */
function isWeekendDate(dateStr: string): boolean {
  const day = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

/** Sales team commission on a day's cash: 10%/20% weekday/weekend on Low Ticket, flat 15% on High Ticket. */
function commissionForDay(date: string, ltCash: number, htCash: number): number {
  return ltCash * (isWeekendDate(date) ? 0.2 : 0.1) + htCash * 0.15;
}

export type DailyOfferRow = {
  date: string;
  ltCashPaid: number;
  ltCashOrganic: number;
  htCashPaid: number;
  htCashOrganic: number;
  /** Webinar VIP purchases. No sales commission; processing comes off in `withDealFees`. */
  vipCashPaid?: number;
  vipCashOrganic?: number;
  /** Bronson AI ($97/mo): 2.4% Whop fee, no sales commission, never financed. */
  aiCashPaid?: number;
  aiCashOrganic?: number;
  /** Templates and SOPs sold on Whop: same costs as Bronson AI. */
  addOnCashPaid?: number;
  addOnCashOrganic?: number;
  /** Low ticket front end, already inside addOnCashPaid: 2.5% processing, no commission. */
  frontEndCash?: number;
  adSpend: number;
  /** Monthly tool expenses, booked in full on the 1st of their month. Bronson only. */
  expenses: number;
  /** Set when the offer's sales team payout is known rather than estimated from cash (Bronson, Aval's revenue-share days). */
  salesTeamPayout?: { paid: number; organic: number };
  /** The high ticket part of salesTeamPayout (Aaron, whose split differs by product). */
  highTicketPayout?: { paid: number; organic: number };
  /** Processing + financing fees on that day's high ticket cash, by traffic source. Set by `withDealFees`. */
  fees?: { paid: number; organic: number };
  /** Refunds + chargebacks by traffic source. Set by `withRefunds` (Bronson and Aaron). */
  refunds?: { paid: number; organic: number };
};

type MarketingRowLike = {
  date: string | null;
  cashCollectedLowTicket: number | null;
  cashCollectedLowTicketPaid: number | null;
  cashCollectedLowTicketOrganic: number | null;
  cashCollectedHighTicket: number | null;
  cashCollectedHighTicketPaid: number | null;
  cashCollectedHighTicketOrganic: number | null;
  vipCashPaid?: number | null;
  vipCashOrganic?: number | null;
  bronsonAiCashPaid?: number | null;
  bronsonAiCashOrganic?: number | null;
  addOnCashPaid?: number | null;
  addOnCashOrganic?: number | null;
  frontEndCash?: number | null;
  adSpendMeta: number | null;
};

/**
 * Everything here comes straight from the Marketing Daily Metrics table —
 * no EOD Closer / Affiliate EOD blending, per the client. Different
 * offers' teams fill this form in differently: Bronson types an explicit
 * Paid figure AND an explicit Organic figure and never touches the Total
 * field; Aval/Ecom Simulation type the Total and only occasionally split
 * out Paid. Deriving Organic as (Total − Paid) — as this used to do —
 * silently zeroed out Bronson's real organic cash every single day,
 * since its Total was always blank.
 *
 * So Paid is trusted as typed, and Organic is whichever is bigger: the
 * explicit Organic figure, or (Total − Paid) — covering an offer that
 * only ever fills in Total. This way neither a missing Total nor a
 * missing explicit Organic field can make real cash disappear. Anything
 * before `AGENCY_DATA_START` is dropped entirely — August and earlier is
 * out of scope for this rollup.
 */
export function buildDailyOfferRows(
  marketing: MarketingRowLike[],
  expensesByMonth: Map<string, number> = new Map()
): DailyOfferRow[] {
  marketing = marketing.filter((r) => r.date !== null && r.date >= AGENCY_DATA_START);
  const ltTotalByDay = sumByDate(marketing, (r) => r.date, (r) => r.cashCollectedLowTicket);
  const ltPaidByDay = sumByDate(marketing, (r) => r.date, (r) => r.cashCollectedLowTicketPaid);
  const ltOrganicByDay = sumByDate(
    marketing,
    (r) => r.date,
    (r) => r.cashCollectedLowTicketOrganic
  );
  const htTotalByDay = sumByDate(marketing, (r) => r.date, (r) => r.cashCollectedHighTicket);
  const htPaidByDay = sumByDate(marketing, (r) => r.date, (r) => r.cashCollectedHighTicketPaid);
  const htOrganicByDay = sumByDate(
    marketing,
    (r) => r.date,
    (r) => r.cashCollectedHighTicketOrganic
  );
  const vipPaidByDay = sumByDate(marketing, (r) => r.date, (r) => r.vipCashPaid ?? null);
  const vipOrganicByDay = sumByDate(marketing, (r) => r.date, (r) => r.vipCashOrganic ?? null);
  const aiPaidByDay = sumByDate(marketing, (r) => r.date, (r) => r.bronsonAiCashPaid ?? null);
  const aiOrganicByDay = sumByDate(marketing, (r) => r.date, (r) => r.bronsonAiCashOrganic ?? null);
  const addOnPaidByDay = sumByDate(marketing, (r) => r.date, (r) => r.addOnCashPaid ?? null);
  const addOnOrganicByDay = sumByDate(marketing, (r) => r.date, (r) => r.addOnCashOrganic ?? null);
  const frontEndByDay = sumByDate(marketing, (r) => r.date, (r) => r.frontEndCash ?? null);
  const adSpendByDay = sumByDate(marketing, (r) => r.date, (r) => r.adSpendMeta);

  // Monthly bills land in full on the 1st of their month, so any range that
  // covers that month (this month, all time, the calendar's day 1) carries
  // the whole bill.
  const expensesByDay = new Map<string, number>();
  for (const [month, total] of expensesByMonth) {
    const date = `${month}-01`;
    if (date >= AGENCY_DATA_START) expensesByDay.set(date, total);
  }

  const dates = new Set<string>([
    ...ltTotalByDay.keys(),
    ...ltPaidByDay.keys(),
    ...ltOrganicByDay.keys(),
    ...htTotalByDay.keys(),
    ...htPaidByDay.keys(),
    ...htOrganicByDay.keys(),
    ...vipPaidByDay.keys(),
    ...vipOrganicByDay.keys(),
    ...aiPaidByDay.keys(),
    ...aiOrganicByDay.keys(),
    ...addOnPaidByDay.keys(),
    ...addOnOrganicByDay.keys(),
    ...adSpendByDay.keys(),
    ...expensesByDay.keys(),
  ]);

  const rows: DailyOfferRow[] = [];
  for (const date of dates) {
    const ltPaid = ltPaidByDay.get(date) ?? 0;
    const ltImpliedOrganic = Math.max(0, (ltTotalByDay.get(date) ?? 0) - ltPaid);
    const ltOrganic = Math.max(ltOrganicByDay.get(date) ?? 0, ltImpliedOrganic);
    const htPaid = htPaidByDay.get(date) ?? 0;
    const htImpliedOrganic = Math.max(0, (htTotalByDay.get(date) ?? 0) - htPaid);
    const htOrganic = Math.max(htOrganicByDay.get(date) ?? 0, htImpliedOrganic);
    rows.push({
      date,
      ltCashPaid: ltPaid,
      ltCashOrganic: ltOrganic,
      htCashPaid: htPaid,
      htCashOrganic: htOrganic,
      vipCashPaid: vipPaidByDay.get(date) ?? 0,
      vipCashOrganic: vipOrganicByDay.get(date) ?? 0,
      aiCashPaid: aiPaidByDay.get(date) ?? 0,
      aiCashOrganic: aiOrganicByDay.get(date) ?? 0,
      addOnCashPaid: addOnPaidByDay.get(date) ?? 0,
      addOnCashOrganic: addOnOrganicByDay.get(date) ?? 0,
      frontEndCash: frontEndByDay.get(date) ?? 0,
      adSpend: adSpendByDay.get(date) ?? 0,
      expenses: expensesByDay.get(date) ?? 0,
    });
  }
  return rows;
}

/** Paid cash that day: affiliate + high ticket + webinar VIP + Bronson AI + templates. */
export function paidCash(r: DailyOfferRow): number {
  return r.ltCashPaid + r.htCashPaid + (r.vipCashPaid ?? 0) + (r.aiCashPaid ?? 0) + (r.addOnCashPaid ?? 0);
}

/** Organic cash that day: affiliate + high ticket + webinar VIP + Bronson AI + templates. */
export function organicCash(r: DailyOfferRow): number {
  return r.ltCashOrganic + r.htCashOrganic + (r.vipCashOrganic ?? 0) + (r.aiCashOrganic ?? 0) + (r.addOnCashOrganic ?? 0);
}

export function cash(r: DailyOfferRow): number {
  return paidCash(r) + organicCash(r);
}

export function sumCash(rows: DailyOfferRow[]): number {
  return rows.reduce((total, r) => total + cash(r), 0);
}

export function sumAdSpend(rows: DailyOfferRow[]): number {
  return rows.reduce((total, r) => total + r.adSpend, 0);
}

export function sumExpenses(rows: DailyOfferRow[]): number {
  return rows.reduce((total, r) => total + r.expenses, 0);
}

export function sumFees(rows: DailyOfferRow[]): { paid: number; organic: number } {
  let paid = 0;
  let organic = 0;
  for (const r of rows) {
    paid += r.fees?.paid ?? 0;
    organic += r.fees?.organic ?? 0;
  }
  return { paid, organic };
}

export function sumRefunds(rows: DailyOfferRow[]): { paid: number; organic: number } {
  return {
    paid: rows.reduce((t, r) => t + (r.refunds?.paid ?? 0), 0),
    organic: rows.reduce((t, r) => t + (r.refunds?.organic ?? 0), 0),
  };
}

/**
 * Fees that come off high ticket cash before profit, from `DEAL_FEES_FROM`:
 * the offer's processing rate on every high ticket dollar, plus its
 * financing rate on financed deals, plus processing on webinar VIP cash. Low ticket carries none (it is an affiliate payout, not a payment
 * we process).
 *
 * `financedByDay` is high ticket cash paid through a financing partner, from
 * the post call notes and follow up payments. Those are dated per deal and
 * don't say Paid or Organic, while the cash here is the form's daily figure,
 * so each calendar month's financing fee is spread over that month's high
 * ticket cash in proportion (and never charged on more cash than the form has).
 */
export function withDealFees(
  rows: DailyOfferRow[],
  financedByDay: Map<string, number>,
  rates: DealFeeRates
): DailyOfferRow[] {
  const htByMonth = new Map<string, number>();
  for (const r of rows) {
    if (r.date < DEAL_FEES_FROM) continue;
    const month = r.date.slice(0, 7);
    htByMonth.set(month, (htByMonth.get(month) ?? 0) + r.htCashPaid + r.htCashOrganic);
  }
  const financedByMonth = new Map<string, number>();
  for (const [date, cash] of financedByDay) {
    if (date < DEAL_FEES_FROM) continue;
    const month = date.slice(0, 7);
    financedByMonth.set(month, (financedByMonth.get(month) ?? 0) + cash);
  }
  return rows.map((r) => {
    if (r.date < DEAL_FEES_FROM) return r;
    const month = r.date.slice(0, 7);
    const monthHt = htByMonth.get(month) ?? 0;
    const financed = Math.min(financedByMonth.get(month) ?? 0, monthHt);
    // Share of the month's high ticket cash that was financed.
    const financedShare = monthHt > 0 ? financed / monthHt : 0;
    const rate = rates.processing + rates.financing * financedShare;
    return {
      ...r,
      fees: {
        paid:
          r.htCashPaid * rate +
          (r.vipCashPaid ?? 0) * VIP_PROCESSING_RATE +
          (r.frontEndCash ?? 0) * LOW_TICKET_PROCESSING_RATE +
          ((r.aiCashPaid ?? 0) + (r.addOnCashPaid ?? 0) - (r.frontEndCash ?? 0)) * WHOP_PROCESSING_RATE,
        organic:
          r.htCashOrganic * rate +
          (r.vipCashOrganic ?? 0) * VIP_PROCESSING_RATE +
          ((r.aiCashOrganic ?? 0) + (r.addOnCashOrganic ?? 0)) * WHOP_PROCESSING_RATE,
      },
    };
  });
}

/** Total sales team commission, split by Paid vs Organic traffic. */
export function sumSalesTeamPayout(rows: DailyOfferRow[]): { paid: number; organic: number } {
  let paid = 0;
  let organic = 0;
  for (const r of rows) {
    paid += r.salesTeamPayout?.paid ?? commissionForDay(r.date, r.ltCashPaid, r.htCashPaid);
    organic +=
      r.salesTeamPayout?.organic ?? commissionForDay(r.date, r.ltCashOrganic, r.htCashOrganic);
  }
  return { paid, organic };
}

/** Affiliate cash (not commission, which is always on attributed cash) runs on the Affiliate PCN at the set payouts from this day (user, 2027-01-01). */
export const PCN_CASH_FROM = "2027-01-01";

/**
 * Swaps logged low ticket cash for TRUE cash. The Marketing Daily Metrics
 * form logs what reps say they sold; the affiliate portal only pays what it
 * tracked. The portal doesn't know Paid from Organic and its dates don't line
 * up day for day with the form, so each calendar month's portal total is
 * spread over that month's logged days, keeping the logged paid / organic
 * proportions. A month the portal has nothing for yet is left as logged, and so
 * is every month from `PCN_CASH_FROM`: the portal only tracks some of the tools.
 */
export function withAttributedLowTicket(
  rows: DailyOfferRow[],
  portalCashByDay: Map<string, number>
): DailyOfferRow[] {
  const logged = new Map<string, number>();
  for (const r of rows) {
    const month = r.date.slice(0, 7);
    logged.set(month, (logged.get(month) ?? 0) + r.ltCashPaid + r.ltCashOrganic);
  }
  const portal = new Map<string, number>();
  for (const [date, cash] of portalCashByDay) {
    if (date < AGENCY_DATA_START || date >= PCN_CASH_FROM) continue;
    const month = date.slice(0, 7);
    portal.set(month, (portal.get(month) ?? 0) + cash);
  }
  return rows.map((r) => {
    const month = r.date.slice(0, 7);
    const loggedCash = logged.get(month) ?? 0;
    const portalCash = portal.get(month);
    if (portalCash === undefined || loggedCash <= 0) return r;
    const rate = portalCash / loggedCash;
    return { ...r, ltCashPaid: r.ltCashPaid * rate, ltCashOrganic: r.ltCashOrganic * rate };
  });
}

/** First day Bronson's sales team was paid by the Commissions tab's rules (Sep 16-30 pay period). */
export const BRONSON_ACTUAL_COMMISSIONS_FROM = "2026-09-16";

/**
 * Bronson is a profit share on PAID traffic only, so only paid-traffic
 * commissions come off the split (`bronsonAgencyProfitByDay` reads the paid
 * side only). From `BRONSON_ACTUAL_COMMISSIONS_FROM` the paid figure is the
 * actual commission from the Commissions tab (`paidByDay`), and the organic
 * side carries the rest of what the team was paid (`organicByDay`) so the
 * page shows the full payout; before that date it stays the paid-only
 * cash-based estimate, since that period was paid out under the old rules.
 */
export function withBronsonActualCommissions(
  rows: DailyOfferRow[],
  paidByDay: Map<string, number>,
  organicByDay: Map<string, number> = new Map()
): DailyOfferRow[] {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  for (const date of [...paidByDay.keys(), ...organicByDay.keys()]) {
    if (date >= BRONSON_ACTUAL_COMMISSIONS_FROM && !byDate.has(date)) {
      byDate.set(date, {
        date,
        ltCashPaid: 0,
        ltCashOrganic: 0,
        htCashPaid: 0,
        htCashOrganic: 0,
        adSpend: 0,
        expenses: 0,
      });
    }
  }
  return Array.from(byDate.values()).map((r) => ({
    ...r,
    salesTeamPayout: {
      paid:
        r.date >= BRONSON_ACTUAL_COMMISSIONS_FROM
          ? (paidByDay.get(r.date) ?? 0)
          : commissionForDay(r.date, r.ltCashPaid, r.htCashPaid),
      organic: r.date >= BRONSON_ACTUAL_COMMISSIONS_FROM ? (organicByDay.get(r.date) ?? 0) : 0,
    },
  }));
}

/** Generic client P&L per day, same shape as every offer's own "Net Cash" stat. */
export function profitByDay(rows: DailyOfferRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of rows) {
    const { paid, organic } = sumSalesTeamPayout([r]);
    const fees = (r.fees?.paid ?? 0) + (r.fees?.organic ?? 0);
    const refunds = (r.refunds?.paid ?? 0) + (r.refunds?.organic ?? 0);
    map.set(r.date, cash(r) - r.adSpend - (paid + organic) - r.expenses - fees - refunds);
  }
  return map;
}

export function profit(rows: DailyOfferRow[]): number {
  return sumMapValues(profitByDay(rows));
}

/** Paid profit that day: paid cash after ad spend, paid commissions, expenses, paid fees and paid refunds. */
function bronsonPaidProfit(r: DailyOfferRow): number {
  const { paid: payoutPaid } = sumSalesTeamPayout([r]);
  // Bills are split 50/50 on their own (user 2026-12-17), so they stay out of paid profit.
  return paidCash(r) - r.adSpend - payoutPaid - (r.fees?.paid ?? 0) - (r.refunds?.paid ?? 0);
}

/** The agency's half of Bronson's bills: always 50%, win or lose on paid. */
export const BRONSON_EXPENSE_SHARE = 0.5;

/** Organic cash that day after its fees and refunds (commissions don't come off organic in the split). */
function bronsonOrganicNet(r: DailyOfferRow): number {
  return organicCash(r) - (r.fees?.organic ?? 0) - (r.refunds?.organic ?? 0);
}

/** Months (YYYY-MM) where paid traffic lost money overall across the rows given. */
function bronsonLosingMonths(rows: DailyOfferRow[]): Set<string> {
  const byMonth = new Map<string, number>();
  for (const r of rows) {
    const month = r.date.slice(0, 7);
    byMonth.set(month, (byMonth.get(month) ?? 0) + bronsonPaidProfit(r));
  }
  return new Set([...byMonth].filter(([, p]) => p < 0).map(([m]) => m));
}

/**
 * Bronson, netted per calendar month: when paid profit is positive, 50% of
 * it plus 20% of organic cash after fees. When paid traffic ran at a loss,
 * the loss comes off organic cash first and the agency gets 20% of what's
 * left (no 50% share of the loss). Per day so it sums to the month: in a
 * losing month each day is 20% of (organic + that day's paid profit).
 */
export function bronsonAgencyProfitByDay(rows: DailyOfferRow[]): Map<string, number> {
  const losing = bronsonLosingMonths(rows);
  const map = new Map<string, number>();
  for (const r of rows) {
    const paidProfit = bronsonPaidProfit(r);
    const organicNet = bronsonOrganicNet(r);
    map.set(
      r.date,
      (losing.has(r.date.slice(0, 7)) ? 0.2 * (organicNet + paidProfit) : 0.5 * paidProfit + 0.2 * organicNet) -
        BRONSON_EXPENSE_SHARE * r.expenses
    );
  }
  return map;
}

/** The two legs of Bronson's split over a range, so the page can show where the number comes from. */
export function bronsonSplitBreakdown(rows: DailyOfferRow[]) {
  const losing = bronsonLosingMonths(rows);
  let paidCashTotal = 0;
  let paidCosts = 0;
  let organicNet = 0;
  let paidGain = 0;
  let paidLoss = 0;
  let expenses = 0;
  for (const r of rows) {
    const paidProfit = bronsonPaidProfit(r);
    expenses += r.expenses;
    paidCashTotal += paidCash(r);
    paidCosts += paidCash(r) - paidProfit;
    organicNet += bronsonOrganicNet(r);
    if (losing.has(r.date.slice(0, 7))) paidLoss += paidProfit;
    else paidGain += paidProfit;
  }
  return {
    paidCash: paidCashTotal,
    paidCosts,
    paidProfit: paidCashTotal - paidCosts,
    paidShare: 0.5 * paidGain,
    organicNet,
    /** Paid loss carried onto organic (zero or negative). */
    paidLoss,
    organicShare: 0.2 * (organicNet + paidLoss),
    /** Bills, split 50/50 outside the 50/20. */
    expenses,
    expenseShare: BRONSON_EXPENSE_SHARE,
    expenseCost: BRONSON_EXPENSE_SHARE * expenses,
  };
}

export function bronsonAgencyProfit(rows: DailyOfferRow[]): number {
  return sumMapValues(bronsonAgencyProfitByDay(rows));
}

/**
 * Aval was a straight revenue share before `AVAL_PROFIT_SPLIT_FROM`: nothing
 * came off for the sales team, so those days carry a zero payout. From that
 * day the payout is the usual cash-based commission (10%/20% weekday/weekend
 * on Low Ticket, 5% setter + 10% closer on High Ticket), paid and organic.
 */
export function withAvalProfitSplit(rows: DailyOfferRow[]): DailyOfferRow[] {
  return rows.map((r) =>
    r.date >= AVAL_PROFIT_SPLIT_FROM ? r : { ...r, salesTeamPayout: { paid: 0, organic: 0 } }
  );
}

/** Aval: 11.5% of (cash minus ad spend, sales team and high ticket fees) — no expenses — per day. Rows must come through `withAvalProfitSplit`. */
export function avalAgencyProfitByDay(rows: DailyOfferRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of rows) {
    const { paid, organic } = sumSalesTeamPayout([r]);
    const fees = (r.fees?.paid ?? 0) + (r.fees?.organic ?? 0);
    map.set(r.date, 0.115 * (cash(r) - r.adSpend - paid - organic - fees));
  }
  return map;
}

export function avalAgencyProfit(rows: DailyOfferRow[]): number {
  return sumMapValues(avalAgencyProfitByDay(rows));
}

/**
 * Sales manager's 5% cut on Bronson, paid out of the agency owner's own
 * split, per day: 5% of top-line organic cash plus 5% of paid profit (after
 * ad spend, sales team and expenses, which all come off paid). No cut on
 * Aval, and none on anything dated after `SALES_MANAGER_LAST_DAY`.
 */
export function bronsonSalesManagerCutByDay(rows: DailyOfferRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of rows) {
    if (r.date > SALES_MANAGER_LAST_DAY) continue;
    const { paid: payoutPaid } = sumSalesTeamPayout([r]);
    const paidProfit = paidCash(r) - r.adSpend - payoutPaid - r.expenses;
    map.set(r.date, 0.05 * organicCash(r) + 0.05 * paidProfit);
  }
  return map;
}

export function bronsonSalesManagerCut(rows: DailyOfferRow[]): number {
  return sumMapValues(bronsonSalesManagerCutByDay(rows));
}

function sumMapValues(map: Map<string, number>): number {
  let total = 0;
  for (const v of map.values()) total += v;
  return total;
}

/* ------------------------------------------------------------------ paid / organic profit splits (Aaron, Andy) */

/**
 * A client deal that splits PROFIT by traffic source (user 2026-12-16):
 *  - Aaron: 70% of paid profit, 30% of organic profit.
 *  - Andy: 7.5% of organic profit; 7.5% of paid profit, or 15% of all of that
 *    month's paid profit once the month's paid cash passes $100K.
 * Paid profit = paid cash − ad spend − paid commissions − expenses − paid fees − paid refunds.
 * Organic profit = organic cash − organic commissions − organic fees − organic refunds.
 * Losing paid month (same rule as Bronson): no paid share, the paid loss comes
 * off organic profit before the organic %. Paid rate and losing months are
 * decided on the whole calendar month (`allRows`), not just the picked range.
 */
export type ProfitSplitDeal = {
  /** Paid % for a calendar month, given that month's total paid cash. */
  paidRate: (monthPaidCash: number) => number;
  organicRate: number;
  /**
   * Set when bills are split at a flat % instead of coming off paid profit
   * (Aaron: 50/50, user 2026-12-17). Expenses then stay out of paid profit
   * and this share of them comes off the agency's cut directly.
   */
  expenseShare?: number;
};

export const AARON_DEAL: ProfitSplitDeal = { paidRate: () => 0.7, organicRate: 0.3, expenseShare: 0.5 };
export const ANDY_PAID_DOUBLES_AT = 100_000;
export const ANDY_DEAL: ProfitSplitDeal = {
  paidRate: (monthPaidCash) => (monthPaidCash > ANDY_PAID_DOUBLES_AT ? 0.15 : 0.075),
  organicRate: 0.075,
};

function splitPaidProfit(r: DailyOfferRow, deal: ProfitSplitDeal): number {
  const { paid } = sumSalesTeamPayout([r]);
  const bills = deal.expenseShare === undefined ? r.expenses : 0;
  return paidCash(r) - r.adSpend - paid - bills - (r.fees?.paid ?? 0) - (r.refunds?.paid ?? 0);
}

/** The agency's flat share of that day's bills, for deals that split them separately. */
function splitExpenseCost(r: DailyOfferRow, deal: ProfitSplitDeal): number {
  return deal.expenseShare === undefined ? 0 : deal.expenseShare * r.expenses;
}

function splitOrganicProfit(r: DailyOfferRow): number {
  const { organic } = sumSalesTeamPayout([r]);
  return organicCash(r) - organic - (r.fees?.organic ?? 0) - (r.refunds?.organic ?? 0);
}

function monthTotals(allRows: DailyOfferRow[], deal: ProfitSplitDeal) {
  const byMonth = new Map<string, { paidCash: number; paidProfit: number }>();
  for (const r of allRows) {
    const m = r.date.slice(0, 7);
    const t = byMonth.get(m) ?? { paidCash: 0, paidProfit: 0 };
    t.paidCash += paidCash(r);
    t.paidProfit += splitPaidProfit(r, deal);
    byMonth.set(m, t);
  }
  return byMonth;
}

export function splitAgencyProfitByDay(rows: DailyOfferRow[], deal: ProfitSplitDeal, allRows: DailyOfferRow[] = rows): Map<string, number> {
  const months = monthTotals(allRows, deal);
  const map = new Map<string, number>();
  for (const r of rows) {
    const m = months.get(r.date.slice(0, 7)) ?? { paidCash: 0, paidProfit: 0 };
    const paid = splitPaidProfit(r, deal);
    const organic = splitOrganicProfit(r);
    const share = m.paidProfit < 0 ? deal.organicRate * (organic + paid) : deal.paidRate(m.paidCash) * paid + deal.organicRate * organic;
    map.set(r.date, share - splitExpenseCost(r, deal));
  }
  return map;
}

export function splitAgencyProfit(rows: DailyOfferRow[], deal: ProfitSplitDeal, allRows: DailyOfferRow[] = rows): number {
  return sumMapValues(splitAgencyProfitByDay(rows, deal, allRows));
}

/** Both legs of a paid / organic split over a range, so the page can show the math. */
export function splitBreakdown(rows: DailyOfferRow[], deal: ProfitSplitDeal, allRows: DailyOfferRow[] = rows) {
  const months = monthTotals(allRows, deal);
  let paidCashTotal = 0;
  let paidProfitTotal = 0;
  let organicProfit = 0;
  let paidShare = 0;
  let paidLoss = 0;
  let expenses = 0;
  let expenseCost = 0;
  const rates = new Set<number>();
  for (const r of rows) {
    const m = months.get(r.date.slice(0, 7)) ?? { paidCash: 0, paidProfit: 0 };
    const paid = splitPaidProfit(r, deal);
    if (deal.expenseShare !== undefined) expenses += r.expenses;
    expenseCost += splitExpenseCost(r, deal);
    paidCashTotal += paidCash(r);
    paidProfitTotal += paid;
    organicProfit += splitOrganicProfit(r);
    if (m.paidProfit < 0) paidLoss += paid;
    else {
      const rate = deal.paidRate(m.paidCash);
      rates.add(rate);
      paidShare += rate * paid;
    }
  }
  return {
    paidCash: paidCashTotal,
    paidCosts: paidCashTotal - paidProfitTotal,
    paidProfit: paidProfitTotal,
    /** The paid % used (one value, or the highest when a range spans months at different rates). */
    paidRate: rates.size ? Math.max(...rates) : deal.paidRate(0),
    paidRateMixed: rates.size > 1,
    paidShare,
    organicNet: organicProfit,
    organicRate: deal.organicRate,
    /** Paid loss carried onto organic (zero or negative). */
    paidLoss,
    organicShare: deal.organicRate * (organicProfit + paidLoss),
    /** Bills split separately (zero when they come off paid profit instead). */
    expenses,
    expenseShare: deal.expenseShare ?? null,
    /** The agency's part of those bills, already taken off the share. */
    expenseCost,
  };
}
