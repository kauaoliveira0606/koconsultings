import type { NextRequest } from "next/server";
import { parseRangeFromRequest } from "@/lib/api-range";
import { AFFILIATE_COMMISSION_RATE, selfCheckoutCash } from "@/lib/affiliate-payouts";
import { FRONT_END_FROM } from "@/lib/front-end-metrics";
import { BOOKINGS_TRACKING_START, countedBookings } from "@/lib/booking-source";
import { paidCallsShowed } from "@/lib/webinar-source-funnel";
import { highTicketBookings } from "@/lib/bronson-funnel";
import { DEAL_FEE_RATES } from "@/lib/deal-fee-rates";
import { dealFees, getFinancedHighTicketCash } from "@/lib/deal-fees";
import { PAYMENT_PLAN_OFFERS } from "@/lib/payment-plans";
import { easternDateString, isDateInRange, toEasternDateOnly } from "@/lib/date-range";
import {
  getLeads,
  getMarketingDailyMetrics,
  getBronsonAffiliateEod,
  getBronsonAffiliateDeals,
  getBronsonAffiliatePcn,
  getBronsonEodCloser,
  getPostCallNotes,
  wasHighTicketPitched,
  getBookings,
} from "@/lib/airtable/tables";
import { isPaidSource, normalizeEmail } from "@/lib/airtable/lead-source-lookup";
import { highTicketCommissionRate, noSetterCash } from "@/lib/high-ticket-commission";
import { COMMISSIONS_OFFERS, getCommissions, getPortalCashByDay } from "@/lib/airtable/commissions";
import { closedDeals, peopleClosedOnEods, peopleCount } from "@/lib/closed-people";
import { average, safeDivide, sum, vslTotals, formFirstByDay, sumByDate, webinarTotals, totalBuyers } from "@/lib/metrics";
import { getAdNumbers } from "@/lib/front-end";
import { getCortanaDays } from "@/lib/cortana-data";

export const revalidate = 60;

/** Bronson AI subscription price per month. */
const BRONSON_AI_MONTHLY_PRICE = 97;

export async function GET(request: NextRequest) {
  const range = parseRangeFromRequest(request);

  const [marketing, leads, affiliateEod, eodCloser, postCallNotes, affiliatePcn, bookings, cortanaDays, adNumbers] =
    await Promise.all([
      getMarketingDailyMetrics(),
      getLeads(),
      getBronsonAffiliateEod(),
      getBronsonEodCloser(),
      getPostCallNotes(),
      getBronsonAffiliatePcn(),
      getBookings().then(highTicketBookings),
      getCortanaDays(),
      getAdNumbers(range).catch((e): Record<string, number | null> => {
        console.error("Cortana ad numbers", e);
        return {};
      }),
    ]);

  const inRangeMarketing = marketing.filter((r) => isDateInRange(r.date, range));
  const inRangeLeads = leads.filter((l) => isDateInRange(l.createdAt, range));
  const inRangeEod = affiliateEod.filter((r) => isDateInRange(r.date, range));
  const inRangeCloser = eodCloser.filter((r) => isDateInRange(r.date, range));
  const inRangePostCallNotes = postCallNotes.filter((r) => isDateInRange(r.date, range));
  const inRangePcn = affiliatePcn.filter((r) => isDateInRange(r.date, range));

  // Close rates count individual people, not deals (user, 2026-12-28).
  const inRangeDeals = closedDeals(inRangePcn);
  const salesCount = sum(inRangeMarketing.map((r) => r.salesLowTicket)) ?? 0;
  // Everyone closed in the range; days with no PCN use the form's people sold.
  const dealDays = new Set(inRangeDeals.map((d) => d.date));
  const peopleAllDays =
    peopleCount(inRangeDeals) +
    (sum(inRangeMarketing.filter((r) => !r.date || !dealDays.has(r.date)).map(totalBuyers)) ?? 0);
  const salesLowTicketPaid = sum(inRangeMarketing.map((r) => r.salesLowTicketPaid));
  // Cortana's spend wins over the typed one from Dec 31 on (user, 2027-01-01), today included.
  const spendByDay = new Map<string, number>();
  for (const r of inRangeMarketing) if (r.date && r.adSpendMeta !== null) spendByDay.set(r.date, (spendByDay.get(r.date) ?? 0) + r.adSpendMeta);
  for (const [date, { spend }] of cortanaDays) if (spend > 0 && isDateInRange(date, range)) spendByDay.set(date, spend);
  const adSpend = sum([...spendByDay.values()]);
  // A $0/range isn't necessarily a tracking bug — it can genuinely mean no
  // paid spend happened in that window. Every paid-derivative metric below
  // keys off this flag so the UI shows "Not Active" instead of a
  // misleading $0.00 or a nonsensical divide-by-zero result.
  const adsActive = (adSpend ?? 0) > 0;
  const cashLowTicket = sum(inRangeMarketing.map((r) => r.cashCollectedLowTicket));
  const cashHighTicketPaidForm = sum(inRangeMarketing.map((r) => r.cashCollectedHighTicketPaid));
  const cashHighTicketOrganicForm = sum(
    inRangeMarketing.map((r) => r.cashCollectedHighTicketOrganic)
  );
  // Cash Collected and Revenue come exclusively from the Marketing Daily
  // Metrics form, per the client — no blending in Affiliate EOD or EOD
  // Closer even though those tables also log a high-ticket cash figure.
  const revenueHighTicket = sum(inRangeMarketing.map((r) => r.revenueHighTicket));
  const cashHighTicket = sum(inRangeMarketing.map((r) => r.cashCollectedHighTicket));
  // Attributed affiliate cash: what the affiliate portal actually tracked and
  // pays on (reversed sales out), as opposed to what the form logged.
  let attributedCashLowTicket: number | null = null;
  for (const [date, cash] of await getPortalCashByDay(COMMISSIONS_OFFERS.bronson)) {
    if (isDateInRange(date, range)) attributedCashLowTicket = (attributedCashLowTicket ?? 0) + cash;
  }
  // Webinar VIP purchases count as cash, split paid / organic like affiliate
  // cash. No sales commission comes off them; 2.5% processing does.
  const webinar = webinarTotals(inRangeMarketing);
  // Bronson AI ($97/mo) cash, split paid / organic: the bigger of the form and
  // Whop per day. Counts in every total, ROAS and split; 2.4% Whop fee, no
  // commission, never financed. Templates and SOPs (Whop only) work the same.
  const aiCashPaid = sum(inRangeMarketing.map((r) => r.bronsonAiCashPaid));
  const aiCashOrganic = sum(inRangeMarketing.map((r) => r.bronsonAiCashOrganic));
  const aiCash = sum(inRangeMarketing.map((r) => r.bronsonAiCash));
  const addOnCashPaid = sum(inRangeMarketing.map((r) => r.addOnCashPaid));
  const addOnCashOrganic = sum(inRangeMarketing.map((r) => r.addOnCashOrganic));
  // Low ticket, already inside addOnCashPaid: only for showing it apart from the templates.
  const frontEndCash = sum(inRangeMarketing.map((r) => r.frontEndCash ?? null));
  const whopCash = (aiCash ?? 0) + (addOnCashPaid ?? 0) + (addOnCashOrganic ?? 0);
  const whopCashPaid = (aiCashPaid ?? 0) + (addOnCashPaid ?? 0);
  const totalCashCollected =
    cashLowTicket !== null ||
    cashHighTicket !== null ||
    webinar.vipCash !== null ||
    aiCash !== null ||
    addOnCashPaid !== null
      ? (cashLowTicket ?? 0) + (cashHighTicket ?? 0) + (webinar.vipCash ?? 0) + whopCash
      : null;
  // Paid and organic leads from Cortana on the days it has (user, 2027-01-01: the Leads table tags
  // everyone from /ai as organic); before that, the Leads table.
  const cortanaLeads = [...cortanaDays].filter(([d]) => isDateInRange(d, range)).map(([, d]) => d);
  const tableLeads = inRangeLeads.filter((l) => !cortanaDays.has(toEasternDateOnly(l.createdAt) ?? ""));
  const tablePaid = tableLeads.filter((l) => isPaidSource(l.source)).length;
  const optInsPaid = tablePaid + (sum(cortanaLeads.map((d) => d.paid)) ?? 0) || null;
  const optInsOrganic = tableLeads.length - tablePaid + (sum(cortanaLeads.map((d) => d.organic)) ?? 0);
  // Days in the selected range, ending no later than today. All Time starts at
  // the first lead.
  const todayEastern = easternDateString();
  const firstLeadDate = inRangeLeads
    .map((l) => toEasternDateOnly(l.createdAt))
    .filter((d): d is string => !!d)
    .sort()[0];
  const optInDaysFrom = range.start ?? firstLeadDate ?? null;
  const optInDaysTo = range.end && range.end < todayEastern ? range.end : todayEastern;
  const optInDays =
    optInDaysFrom && optInDaysFrom <= optInDaysTo
      ? Math.round((Date.parse(`${optInDaysTo}T00:00:00Z`) - Date.parse(`${optInDaysFrom}T00:00:00Z`)) / 86_400_000) + 1
      : null;
  const cashLowTicketPaid = sum(inRangeMarketing.map((r) => r.cashCollectedLowTicketPaid));
  const cashLowTicketOrganic = sum(inRangeMarketing.map((r) => r.cashCollectedLowTicketOrganic));

  const pickups = sum(inRangeEod.map((r) => r.pickups));
  const dials = sum(inRangeEod.map((r) => r.outboundDials));
  const softwarePitched = sum(inRangeEod.map((r) => r.softwarePitched));
  const softwareClosed = sum(inRangeEod.map((r) => r.softwareClosed));
  const peopleClosed = peopleClosedOnEods(inRangeEod, inRangeDeals);
  const highTicketCallsPitched = sum(inRangeEod.map((r) => r.highTicketCallsPitched));
  const newHighTicketCallsBooked = sum(inRangeEod.map((r) => r.newHighTicketCallsBooked));

  const highTicketPitched = inRangePostCallNotes.filter(wasHighTicketPitched).length;
  // Form first per day; EOD Closer, then Affiliate EOD, only fill days the
  // form left blank. Same order as the Weekly Scorecard.
  const highTicketClosed =
    formFirstByDay(inRangeMarketing, (r) => r.date, (r) => r.highTicketDealsClosed, [
      sumByDate(inRangeCloser, (r) => r.date, (r) => r.dealsClosed),
      sumByDate(inRangeEod, (r) => r.date, (r) => r.highTicketSetClosed),
    ]) ?? 0;
  const highTicketCallsBooked = formFirstByDay(
    inRangeMarketing,
    (r) => r.date,
    (r) => r.callsBooked,
    [
      sumByDate(inRangeCloser, (r) => r.date, (r) => r.callsBooked),
      sumByDate(inRangeEod, (r) => r.date, (r) => r.highTicketCallsOnCalendar),
    ]
  );
  const highTicketCallsShowed = formFirstByDay(
    inRangeMarketing,
    (r) => r.date,
    (r) => r.callsShowed,
    [
      sumByDate(inRangeCloser, (r) => r.date, (r) => r.callsShowed),
      sumByDate(inRangeEod, (r) => r.date, (r) => r.highTicketCallsShowed),
    ]
  );

  // Show rate without cancelled calls (user, 2026-11-18): showed ÷ (booked − cancelled).
  // Cancelled Calls only exists on the EOD Closer form, so all three come from it.
  const closerBooked = sum(inRangeCloser.map((r) => r.callsBooked));
  const closerCancelled = sum(inRangeCloser.map((r) => r.cancelledCalls ?? null)) ?? 0;
  const closerShowed = sum(inRangeCloser.map((r) => r.callsShowed));
  const highTicketCallsHeld = closerBooked == null ? null : closerBooked - closerCancelled;

  // Tier 1 keystone: the single number that captures show rate, close rate,
  // average price, and collections all at once for the high-ticket side.
  const collectedPerBookedCallHT = safeDivide(cashHighTicket, highTicketCallsBooked || null);

  // Deals the buyer checked out alone pay no commission. Only since the PCN sets the cash.
  const { deals, paid: paidLeads } = await getBronsonAffiliateDeals();
  const selfCheckout = selfCheckoutCash(
    deals.filter((d) => d.date && d.date >= FRONT_END_FROM && isDateInRange(d.date, range)),
    paidLeads
  );

  // Refund / Chargeback — from the offer's "Refunds" table, overlaid on the
  // marketing rows by getMarketingDailyMetrics.
  const refundCount = sum(inRangeMarketing.map((r) => r.refundCount));
  const refundDollars = sum(inRangeMarketing.map((r) => r.refundDollars));
  const chargebackCount = sum(inRangeMarketing.map((r) => r.chargebackCount));
  const chargebackDollars = sum(inRangeMarketing.map((r) => r.chargebackDollars));
  const refundChargebackDollars =
    refundDollars !== null || chargebackDollars !== null
      ? (refundDollars ?? 0) + (chargebackDollars ?? 0)
      : null;

  // Net Cash: Cash Collected − Ad Spend − affiliate/closer/setter
  // commissions − fees − refunds. Low-ticket affiliate commission is a flat 10% (no weekend
  // rate anymore); high-ticket is the closer's 10% plus the setter's 5%
  // on deals that had one, after fees, at the rate this range's deals really pay.
  const lowTicketCommission =
    cashLowTicket !== null ? Math.max(0, cashLowTicket - selfCheckout.total) * AFFILIATE_COMMISSION_RATE : null;
  const { highTicketDeals } = await getCommissions(COMMISSIONS_OFFERS.bronson, range);
  const paidDeals = highTicketDeals.filter((d) => d.leadSource === "paid");
  const highTicketCommission = cashHighTicket !== null ? cashHighTicket * highTicketCommissionRate(highTicketDeals) : null;
  const totalCommissions = (lowTicketCommission ?? 0) + (highTicketCommission ?? 0);
  // Processing (2.5% of all high ticket cash) and financing (a further 15% of
  // financed deals) come off before anything counts as net.
  const fees = dealFees({
    cashHighTicket,
    cashHighTicketPaid: cashHighTicketPaidForm,
    vipCash: webinar.vipCash,
    vipCashPaid: webinar.vipCashPaid,
    lowTicketCash: frontEndCash,
    whopCash: whopCash - (frontEndCash ?? 0),
    whopCashPaid: whopCashPaid - (frontEndCash ?? 0),
    financedCash: await getFinancedHighTicketCash(PAYMENT_PLAN_OFFERS.bronson.baseId, range),
  }, DEAL_FEE_RATES.bronson);
  const netCash =
    totalCashCollected !== null
      ? totalCashCollected - (adSpend ?? 0) - totalCommissions - fees.totalFees - (refundChargebackDollars ?? 0)
      : null;
  // Front-End ROAS: paid cash (low ticket + high ticket + VIP + Bronson AI + templates) after its fees, per ad dollar.
  const paidCash =
    cashLowTicketPaid !== null ||
    cashHighTicketPaidForm !== null ||
    webinar.vipCashPaid !== null ||
    aiCashPaid !== null ||
    addOnCashPaid !== null
      ? (cashLowTicketPaid ?? 0) +
        (cashHighTicketPaidForm ?? 0) +
        (webinar.vipCashPaid ?? 0) +
        whopCashPaid
      : null;
  const frontEndRoas =
    adsActive && paidCash !== null ? safeDivide(paidCash - fees.paidFees, adSpend) : null;
  // Net ROAS: the same, after the sales team's commissions on that paid cash too
  // (flat 10% on affiliate, self checkout left out, and high ticket at its deals' real rate).
  const paidCommissions =
    Math.max(0, (cashLowTicketPaid ?? 0) - selfCheckout.paid) * AFFILIATE_COMMISSION_RATE +
    (cashHighTicketPaidForm ?? 0) * highTicketCommissionRate(paidDeals.length ? paidDeals : highTicketDeals);
  const netRoas =
    adsActive && paidCash !== null
      ? safeDivide(paidCash - fees.paidFees - paidCommissions, adSpend)
      : null;

  // Ad spend only buys paid calls (user, 2026-10-19): cost per call is over the
  // paid Calendly bookings made in range (lead tagged paid; reschedules once).
  const paidCallsBooked = countedBookings(bookings).filter(
    (b) => b.source === "Paid" && isDateInRange(b.bookedDate, range),
  ).length;
  // Only the ad spend from days bookings are tracked, so older spend isn't put on these calls.
  const trackedSpend = sum([...spendByDay].filter(([date]) => date >= BOOKINGS_TRACKING_START).map(([, spend]) => spend));
  const costPerCallHT = adsActive ? safeDivide(trackedSpend, paidCallsBooked || null) : null;
  // Cost per live call: the same spend over the paid bookings that showed (a Post Call Note after booking, not a no show).
  const paidCallsLive = paidCallsShowed(bookings, postCallNotes, (d) => isDateInRange(d, range)).showed;
  const costPerLiveCallHT = adsActive ? safeDivide(trackedSpend, paidCallsLive || null) : null;

  // Time to Close: average days from a lead's opt-in to the call that
  // actually collected cash for them, matched by email via Affiliate PCN.
  // Post Call Note has no lead-email field on this offer, so it can't be
  // matched the same way — this only covers the low-ticket affiliate motion.
  const leadCreatedAtByEmail = new Map<string, string>();
  for (const l of leads) {
    const email = normalizeEmail(l.email);
    if (!email || !l.createdAt) continue;
    const existing = leadCreatedAtByEmail.get(email);
    if (!existing || l.createdAt < existing) leadCreatedAtByEmail.set(email, l.createdAt);
  }
  const daysBetween = (from: string, to: string) =>
    (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 864e5;
  const closeLags: number[] = [];
  for (const r of inRangePcn) {
    if (r.cpaCash === null || !r.date) continue;
    const createdAt = leadCreatedAtByEmail.get(normalizeEmail(r.leadEmail) ?? "");
    if (!createdAt) continue;
    const lag = daysBetween(createdAt, r.date);
    if (lag >= 0) closeLags.push(lag);
  }
  const avgDaysToClose = average(closeLags);

  // Total cash collected minus refunds and chargebacks in the same range.
  const cashAfterRefunds =
    totalCashCollected !== null ? totalCashCollected - (refundChargebackDollars ?? 0) : null;
  // Bronson AI ($97/mo): sold is form first per day with the closers' EOD
  // filling blank days (like high ticket deals closed). Churn only lives on the form. Lost billing
  // is what those cancelled subscribers won't pay from now on.
  const bronsonAiSales = formFirstByDay(inRangeMarketing, (r) => r.date, (r) => r.bronsonAiSales, [
    sumByDate(inRangeCloser, (r) => r.date, (r) => r.bronsonAiSales ?? null),
  ]);
  const bronsonAiChurned = sum(inRangeMarketing.map((r) => r.bronsonAiChurned));
  const bronsonAiLostMonthly =
    bronsonAiChurned !== null ? bronsonAiChurned * BRONSON_AI_MONTHLY_PRICE : null;
  const bronsonAi = {
    price: BRONSON_AI_MONTHLY_PRICE,
    sales: bronsonAiSales,
    salesPaid: sum(inRangeMarketing.map((r) => r.bronsonAiSalesPaid)),
    salesOrganic: sum(inRangeMarketing.map((r) => r.bronsonAiSalesOrganic)),
    cash: aiCash,
    cashPaid: aiCashPaid,
    cashOrganic: aiCashOrganic,
    churned: bronsonAiChurned,
    netNew:
      bronsonAiSales !== null || bronsonAiChurned !== null
        ? (bronsonAiSales ?? 0) - (bronsonAiChurned ?? 0)
        : null,
    churnRate: safeDivide(bronsonAiChurned, bronsonAiSales || null),
    lostMonthly: bronsonAiLostMonthly,
    lostYearly: bronsonAiLostMonthly !== null ? bronsonAiLostMonthly * 12 : null,
    newMonthly: bronsonAiSales !== null ? bronsonAiSales * BRONSON_AI_MONTHLY_PRICE : null,
  };

  const highTicketDealsClosedPaid = sum(inRangeMarketing.map((r) => r.highTicketDealsClosedPaid));

  const vsl = vslTotals(inRangeMarketing);
  // Opt-in rate only counts paid leads from days that actually have VSL
  // views, so days before a VSL existed can't inflate the rate.
  const vslDays = new Set(
    inRangeMarketing.filter((r) => (r.vslViews ?? 0) > 0).map((r) => r.date)
  );
  const paidLeadsOnVslDays = inRangeLeads.filter(
    (l) => isPaidSource(l.source) && vslDays.has(toEasternDateOnly(l.createdAt))
  ).length;

  return Response.json({
    // Tier 1 — Keystone
    totalCashCollected,
    collectedPerBookedCallHT,
    // Front-end keystone: Cash Collected — Low Ticket (Paid) ÷ Paid Opt-Ins,
    // not total cash — this is specifically the paid front-end's efficiency.
    cashCollectedPerOptInPaid: safeDivide(cashLowTicketPaid, optInsPaid),
    netCash,
    frontEndRoas,
    netRoas,
    processingFees: fees.processingFees,
    financingFees: fees.financingFees,
    financedCash: fees.financedCash,
    lowTicketCommission,
    selfCheckoutCash: selfCheckout.total,
    highTicketCommission,
    noSetterCash: noSetterCash(highTicketDeals),
    adsActive,

    // Tier 2 — Revenue breakdown
    cashCollectedLowTicket: cashLowTicket,
    cashCollectedLowTicketPaid: cashLowTicketPaid,
    cashCollectedLowTicketOrganic: cashLowTicketOrganic,
    cashCollectedHighTicket: cashHighTicket,
    cashCollectedHighTicketPaid: cashHighTicketPaidForm,
    cashCollectedHighTicketOrganic: cashHighTicketOrganicForm,
    adSpend,

    // Tier 3 — Acquisition
    optInsPaid,
    optInsOrganic,
    optInDays,
    landingPageConnectRate: average(inRangeMarketing.map((r) => r.landingPageConnectRate)),
    // Form's typed opt-in rate first (client rule); otherwise paid leads /
    // VSL views, calculated.
    optInRate:
      average(inRangeMarketing.map((r) => r.optInRate)) ??
      safeDivide(paidLeadsOnVslDays, vsl.vslViews),
    // Ad spend ÷ paid leads in Cortana; if Cortana can't be read, the Scorecard's.
    costPerLeadPaid:
      adNumbers["Cost per Lead (Meta)"] ??
      average(inRangeMarketing.map((r) => r.costPerLeadMeta)) ??
      (adsActive ? safeDivide(adSpend, optInsPaid) : null),

    // Tier 4 — Front-end conversion
    pickups,
    dials,
    pickupRate: safeDivide(pickups, dials),
    base44Signups: sum(inRangeMarketing.map((r) => r.base44Signups)),
    base44Cash: sum(inRangeMarketing.map((r) => r.base44Cash)),
    softwarePitched,
    pitchRate: safeDivide(softwarePitched, pickups),
    sales: salesCount,
    averageOrderValueLowTicket: safeDivide(cashLowTicket, sum(inRangeMarketing.map(totalBuyers)) || null),
    averageOrderValueHighTicket: safeDivide(cashHighTicket, highTicketClosed || null),
    // People closed ÷ pickups; one buyer of three tools is one close. The form's
    // typed close rate is ignored since it isn't on pickups.
    peopleClosed,
    closeRateLowTicket: safeDivide(peopleClosed, pickups || null),
    connectionRate:
      average(inRangeMarketing.map((r) => r.connectionRate)) ??
      safeDivide(pickups, (optInsPaid ?? 0) + optInsOrganic || null),

    // Tier 5 — High-ticket backend
    highTicketCallsBooked,
    highTicketCallsShowed,
    highTicketShowRate: safeDivide(highTicketCallsShowed, highTicketCallsBooked || null),
    highTicketCancelledCalls: closerCancelled,
    highTicketCallsHeld,
    highTicketShowRateExCancelled: safeDivide(closerShowed, highTicketCallsHeld || null),
    highTicketPitched,
    highTicketClosed,
    highTicketCloseRate: safeDivide(highTicketClosed, highTicketCallsShowed || null),
    newHighTicketCallsBooked,
    highTicketBookingRateFromLowTicket: safeDivide(newHighTicketCallsBooked, softwareClosed || null),
    // Per the client: of the software the setters closed, how many of those
    // buyers they pitched a high ticket call to. Both from the Affiliate EOD.
    softwareClosed,
    highTicketCallsPitched,
    highTicketPitchRate: safeDivide(highTicketCallsPitched, softwareClosed || null),
    revenueHighTicket,

    // Tier 6 — Unit economics (paid only — CAC is inherently a paid concept)
    cacLowTicketPaid: adsActive ? safeDivide(adSpend, salesLowTicketPaid || null) : null,
    cacHighTicketPaid: safeDivide(adSpend, highTicketDealsClosedPaid || null),
    costPerCallHT,
    costPerLiveCallHT,
    leadToCloseRate: safeDivide(peopleAllDays || null, (optInsPaid ?? 0) + optInsOrganic || null),
    avgDaysToClose,

    // Tier 7 — Funnel / marketing health (diagnostic)
    ...vsl,
    // The form's own typed rate when the team filled it in; otherwise worked
    // out from what the form does have: low ticket sales ÷ opt-ins, per source.
    // (Aval's form has no paid conversion column at all, so paid is always computed there.)
    funnelConversionRatePaid:
      average(inRangeMarketing.map((r) => r.funnelConversionRatePaid)) ??
      safeDivide(salesLowTicketPaid, optInsPaid),
    funnelConversionRateOrganic:
      average(inRangeMarketing.map((r) => r.funnelConversionRateOrganic)) ??
      safeDivide(
        sum(inRangeMarketing.map((r) => r.salesLowTicketOrganic)),
        optInsOrganic || null
      ),

    webinar,
    bronsonAi,
    frontEndCash,
    addOnCashPaid,
    addOnCashOrganic,
    attributedCashLowTicket,

    refundCount,
    refundDollars,
    chargebackCount,
    chargebackDollars,
    refundChargebackDollars,
    cashAfterRefunds,
    refundChargebackRate: safeDivide(refundChargebackDollars, totalCashCollected),
  });
}
