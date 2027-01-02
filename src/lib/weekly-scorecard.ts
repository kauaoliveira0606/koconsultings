import { isYearlyPlan } from "./plan";
import type { NetCosts } from "./net-roas";
import type { RowPlan } from "./scorecard-targets";
import type { ConnectionDay } from "./connection-rate";
import type { StatFormat } from "./format";
import type { BookingRow, MasterclassRegistrantRow } from "@/lib/airtable/tables";
import {
  BOOKINGS_TRACKING_START,
  connectedBookingIds,
  countedBookings,
  isConnectable,
  sessionShows,
  stayedUntilPitch,
  type BookingSource,
  type SourceBookingStats,
} from "./booking-source";
import type {
  BronsonAffiliateEodRow,
  BronsonEodCloserRow,
  ConnectedCallRow,
  LeadRow,
  MarketingDailyMetricRow,
} from "./airtable/tables";
import type { GhlConnection } from "./connection-rate";
import { computeAttributionBuckets } from "./attribution";
import { isOrganicSource, isPaidSource } from "./airtable/lead-source-lookup";
import { easternDateString, toEasternDateOnly } from "./date-range";
import { peopleClosedOnEods, peopleCount, type ClosedDeal } from "./closed-people";
import { average, organicBuyers, paidBuyers, roas, safeDivide, sum, totalBuyers, vslTotals } from "./metrics";
import type { getGoals } from "./goals";

export type CellStatus = "green" | "yellow" | "red" | null;
export type GoalDirection = "higher" | "lower";

export type ScorecardCell = {
  date: string;
  value: number | null;
  status: CellStatus;
};

export type ScorecardRow = {
  key: string;
  label: string;
  format: StatFormat;
  goal: number | null;
  goalDirection: GoalDirection | null;
  /** The "bad" line, when the goal has one (see cellStatus). */
  redAt?: number | null;
  /** Cash-collected rows are highlighted orange in the grid. */
  cash: boolean;
  days: ScorecardCell[];
  week: { value: number | null; status: CellStatus };
  /** Set by applyToGroups (lib/scorecard-targets.ts) for Bronson and Aaron. */
  weekly?: boolean;
  /** The target, or for weekly totals the share of it due by now. */
  dueSoFar?: number | null;
  plan?: RowPlan | null;
};

export type ScorecardGroup = {
  emoji: string;
  title: string;
  rows: ScorecardRow[];
};

export type WeeklyScorecardPayload = {
  weekStart: string;
  weekEnd: string;
  weekLabel: string;
  dayDates: string[];
  isCurrentWeek: boolean;
  groups: ScorecardGroup[];
};

/** ISO date math done in UTC so DST never shifts a day. */
export function isoAddDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function todayIso(now: Date = new Date()): string {
  return easternDateString(now);
}

/** The Sunday on or before `iso` — weeks run Sunday → Saturday here. */
export function sundayOf(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return isoAddDays(iso, -dow);
}

export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => isoAddDays(weekStart, i));
}

function formatWeekLabel(weekStart: string, weekEnd: string): string {
  const s = new Date(`${weekStart}T00:00:00Z`);
  const e = new Date(`${weekEnd}T00:00:00Z`);
  const month = (d: Date) => d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const sameMonth = s.getUTCMonth() === e.getUTCMonth();
  const year = e.getUTCFullYear();
  return sameMonth
    ? `${month(s)} ${s.getUTCDate()} – ${e.getUTCDate()}, ${year}`
    : `${month(s)} ${s.getUTCDate()} – ${month(e)} ${e.getUTCDate()}, ${year}`;
}

/**
 * Green at or past the goal. `redAt` is the "bad" line: past it is red, and
 * between the two is yellow. Without one, red starts 20% off the goal.
 */
export function cellStatus(
  actual: number | null,
  goal: number | null,
  direction: GoalDirection | null,
  redAt: number | null = null,
): CellStatus {
  if (actual === null || goal === null || direction === null || !Number.isFinite(actual)) {
    return null;
  }
  if (direction === "higher") {
    if (actual >= goal) return "green";
    if (actual >= (redAt ?? goal * 0.8)) return "yellow";
    return "red";
  }
  if (actual <= goal) return "green";
  if (actual <= (redAt ?? goal * 1.2)) return "yellow";
  return "red";
}

/** Affiliate EOD, summed across all setter rows for one day. */
type EodDay = {
  dials: number | null;
  pickups: number | null;
  pitched: number | null;
  closed: number | null;
  cashLowTicket: number | null;
  // high ticket — the setters log this on their Affiliate EOD
  htBooked: number | null;
  htShowed: number | null;
  htClosed: number | null;
  htCash: number | null;
  newHtBooked: number | null;
  // Self-booked high ticket leads: given to the setter to reach out to / reached live.
  sbReach: number | null;
  sbConnected: number | null;
};

/** EOD Closer, summed across all closer rows for one day (legacy fallback). */
type CloserDay = {
  callsBooked: number | null;
  callsShowed: number | null;
  dealsClosed: number | null;
  cashHighTicket: number | null;
};

/**
 * Everything a single day's cell needs. The Marketing Daily Metrics form is
 * the source of truth for every metric it tracks (sales, dials, high-ticket
 * calls/closes, cash, ad spend, and the rates the team types in: CPL,
 * opt-in, funnel conversion, close and connection rate); everything else
 * (EOD roll-ups, Leads table, VTurb, calculated rates) only fills a day
 * the form left blank, plus what only they track (pitched, pickups).
 */
type DayCtx = {
  date: string;
  m?: MarketingDailyMetricRow;
  eod?: EodDay;
  closer?: CloserDay;
  paidLeads: number;
  organicLeads: number;
  conn?: ConnectionDay;
  /** Affiliate PCN closes logged that day, and how many were Yearly plans. */
  /** Deals closed that day with who bought them; undefined when the offer still counts deals. */
  deals?: ClosedDeal[];
  /** The deals carry a paid / organic tag; otherwise that split comes from the form. */
  dealsTagged?: boolean;
  pcnTotal: number;
  pcnYearly: number;
  /** Connected (1+ min) calls by lead tag; null before tag tracking started. */
  connectedPaid: number | null;
  connectedOrganic: number | null;
  /** Calendly bookings made that day by source (Bronson); null before tracking. */
  bk: Record<BookingSource, SourceBookingStats> | null;
  /** Registrants who stayed until the pitch that session day, by source. */
  stayed: Record<BookingSource, number> | null;
  /** Registered / attended live for that session day, by source. */
  shows: Record<BookingSource, { registered: number; attended: number }> | null;
  /** Minutes to first call, summed over that day's opt-ins who have been called. */
  speed?: { minutes: number; called: number };
};

/**
 * Optional per-offer inputs for rows that live outside the shared form/EOD
 * tables. Any piece left out just renders that row blank.
 */
export type LeadsByDay = Map<string, { paid: number; organic: number }>;

/** A day whose leads were all outside the US. */
const NO_LEADS = Object.fromEntries(["total", "paid", "organic", "paidOptIns", "buyers"].map((k) => [k, { leads: 0, connected: 0 }])) as ConnectionDay;

export type ScorecardExtras = {
  /** Connection per opt-in day straight from GHL; wins on the days it has. */
  connectionByDay?: GhlConnection;
  /** Paid and organic leads per day from Cortana; wins over the Leads table on the days it has (Bronson). */
  leadsByDay?: LeadsByDay;
  /** Fees and commissions on paid cash for the week given its Sunday (Net ROAS); without it that row is blank. */
  netCosts?: (weekStart: string) => Promise<NetCosts>;
  /** Rows to show and their order; defaults to the full layout. */
  layout?: ScorecardLayout;
  pcn?: { date: string | null; plan: string | null }[];
  /** Close rates count individual people from these instead of deals. */
  closes?: { deals: ClosedDeal[]; tagged: boolean };
  connected?: ConnectedCallRow[];
  connectionTrackingStart?: string;
  /** Narrows that further, for days whose calls are from another funnel (Bronson). */
  connectionTracked?: (date: string) => boolean;
  /** Speed to Lead rows, already de-duplicated and timed in working hours. */
  speedToLead?: { createdAt: string | null; firstCallAt: string | null; minutesToCall: number | null }[];
  /** Bronson: Calendly bookings with the lead's masterclass paid / organic tag. */
  bookings?: BookingRow[];
  registrants?: MasterclassRegistrantRow[];
  attribution?: {
    portal: {
      date: string | null;
      brand: string | null;
      purchases: number | null;
    }[];
    pcn: {
      date: string | null;
      brand?: string | null;
      software?: string | null;
    }[];
    brands: string[];
    dataFloor: string;
    /** Score the attribution row on each day, not just the week total. */
    daily?: boolean;
  };
};

const num = (v: number | null | undefined): number | null =>
  v === null || v === undefined || !Number.isFinite(v) ? null : v;

// --- per-day component accessors (form first, EOD fallback) ---
const dAdSpend = (c: DayCtx) => (c.m ? num(c.m.adSpendMeta) : null);
const dSalesLT = (c: DayCtx) =>
  (c.m ? num(c.m.salesLowTicket) : null) ?? (c.eod ? num(c.eod.closed) : null);
const dPitched = (c: DayCtx) => (c.eod ? num(c.eod.pitched) : null);
// Affiliate close rate stays inside the EOD (closed and pitched both from
// the same setter reports) so the two sides always describe the same calls.
const dEodClosed = (c: DayCtx) => (c.eod ? num(c.eod.closed) : null);
const dPickups = (c: DayCtx) => (c.eod ? num(c.eod.pickups) : null);
const dDials = (c: DayCtx) => (c.m ? num(c.m.dials) : null) ?? (c.eod ? num(c.eod.dials) : null);
// Cash Collected comes exclusively from the Marketing Daily Metrics form,
// per the client — no blending in Affiliate EOD or EOD Closer even though
// those tables also log a cash figure.
const dCashLT = (c: DayCtx) => (c.m ? num(c.m.cashCollectedLowTicket) : null);
const dCashHT = (c: DayCtx) => (c.m ? num(c.m.cashCollectedHighTicket) : null);
const dVipCashPaid = (c: DayCtx) => (c.m ? num(c.m.vipCashPaid) : null);
const dVipCashOrg = (c: DayCtx) => (c.m ? num(c.m.vipCashOrganic) : null);
const dAiCashPaid = (c: DayCtx) => (c.m ? num(c.m.bronsonAiCashPaid) : null);
const dAiCashOrg = (c: DayCtx) => (c.m ? num(c.m.bronsonAiCashOrganic) : null);
const dAddOnCashPaid = (c: DayCtx) => (c.m ? num(c.m.addOnCashPaid) : null);
const dAddOnCashOrg = (c: DayCtx) => (c.m ? num(c.m.addOnCashOrganic) : null);
// Total cash: affiliate + high ticket + webinar VIP + Bronson AI + templates.
const dTotalCash = (c: DayCtx) => {
  const parts = [dCashLT(c), dCashHT(c), dVipCashPaid(c), dVipCashOrg(c), dAiCashPaid(c), dAiCashOrg(c), dAddOnCashPaid(c), dAddOnCashOrg(c)];
  if (parts.every((v) => v === null)) return null;
  return parts.reduce((t: number, v) => t + (v ?? 0), 0);
};
/**
 * Effective Paid/Organic opt-in count for the day. The Leads table is the
 * live source going forward, but it's only been tracking since the switch —
 * on any day it has nothing, fall back to the Marketing Daily Metrics
 * form's "Opt ins (Paid/Organic)" count, which is what was tracked before.
 */
const dPaidLeads = (c: DayCtx): number | null => {
  if (c.paidLeads > 0) return c.paidLeads;
  if (c.m) return c.m.optInsPaid ?? 0;
  return null;
};
const dOrganicLeads = (c: DayCtx): number | null => {
  if (c.organicLeads > 0) return c.organicLeads;
  if (c.m) return c.m.optInsOrganic ?? 0;
  return null;
};
const dLeads = (c: DayCtx) => (dPaidLeads(c) ?? 0) + (dOrganicLeads(c) ?? 0);

// --- paid / organic splits (Marketing Daily Metrics form only) ---
const dSalesLTPaid = (c: DayCtx) => (c.m ? num(c.m.salesLowTicketPaid) : null);
const dSalesLTOrg = (c: DayCtx) => (c.m ? num(c.m.salesLowTicketOrganic) : null);
const dCashLTPaid = (c: DayCtx) => (c.m ? num(c.m.cashCollectedLowTicketPaid) : null);
const dCashLTOrg = (c: DayCtx) => (c.m ? num(c.m.cashCollectedLowTicketOrganic) : null);
const dCashHTPaid = (c: DayCtx) => (c.m ? num(c.m.cashCollectedHighTicketPaid) : null);
const dCashHTOrg = (c: DayCtx) => (c.m ? num(c.m.cashCollectedHighTicketOrganic) : null);
/** All paid cash that day, affiliate + high ticket + webinar VIP + Bronson AI + templates: what ROAS is measured on. */
const dCashPaid = (c: DayCtx) => {
  const parts = [dCashLTPaid(c), dCashHTPaid(c), dVipCashPaid(c), dAiCashPaid(c), dAddOnCashPaid(c)];
  return parts.every((v) => v === null) ? null : parts.reduce((t: number, v) => t + (v ?? 0), 0);
};
/** All organic cash that day, the same five parts. */
const dCashOrg = (c: DayCtx) => {
  const parts = [dCashLTOrg(c), dCashHTOrg(c), dVipCashOrg(c), dAiCashOrg(c), dAddOnCashOrg(c)];
  return parts.every((v) => v === null) ? null : parts.reduce((t: number, v) => t + (v ?? 0), 0);
};

// Unique buyers, what AOV is measured on (people sold; sales when not logged).
const dBuyers = (c: DayCtx) => (c.m ? totalBuyers(c.m) : null) ?? dSalesLT(c);
const dBuyersPaid = (c: DayCtx) => (c.m ? paidBuyers(c.m) : null);
const dBuyersOrg = (c: DayCtx) => (c.m ? organicBuyers(c.m) : null);
// Cost per lead's denominator on days the form has no typed CPL.
const dCplLeads = (c: DayCtx) => dWebinarOptInsPaid(c) ?? (c.m ? num(c.m.optInsPaid) : null);

// --- high-ticket: form first, then EOD Closer, then Affiliate EOD (same
// order as the Overview cards) ---
const firstOf = (...vals: (number | null | undefined)[]) => {
  for (const v of vals) if (num(v) !== null) return v as number;
  return null;
};
const dHtBooked = (c: DayCtx) => firstOf(c.m?.callsBooked, c.closer?.callsBooked, c.eod?.htBooked);
const dHtShowed = (c: DayCtx) => firstOf(c.m?.callsShowed, c.closer?.callsShowed, c.eod?.htShowed);
const dHtClosed = (c: DayCtx) =>
  firstOf(c.m?.highTicketDealsClosed, c.closer?.dealsClosed, c.eod?.htClosed);

const dNewHtBooked = (c: DayCtx) => (c.eod ? num(c.eod.newHtBooked) : null);
const dRevenueHT = (c: DayCtx) => (c.m ? num(c.m.revenueHighTicket) : null);
const dHtClosedPaid = (c: DayCtx) => (c.m ? num(c.m.highTicketDealsClosedPaid) : null);
const dHtClosedOrg = (c: DayCtx) => (c.m ? num(c.m.highTicketDealsClosedOrganic) : null);
// --- webinar funnel (Marketing Daily Metrics form only) ---
const addBoth = (a: number | null, b: number | null) =>
  a === null && b === null ? null : (a ?? 0) + (b ?? 0);
const dVipPurchases = (c: DayCtx) =>
  c.m ? addBoth(num(c.m.vipPurchasesPaid), num(c.m.vipPurchasesOrganic)) : null;
const dVipCash = (c: DayCtx) => addBoth(dVipCashPaid(c), dVipCashOrg(c));
const dWebinarOptInsPaid = (c: DayCtx) => (c.m ? num(c.m.webinarOptInsPaid) : null);
const dWebinarOptInsOrg = (c: DayCtx) => (c.m ? num(c.m.webinarOptInsOrganic) : null);
const dVipPurchasesPaid = (c: DayCtx) => (c.m ? num(c.m.vipPurchasesPaid) : null);
const dVipPurchasesOrg = (c: DayCtx) => (c.m ? num(c.m.vipPurchasesOrganic) : null);
const dRefundCb = (c: DayCtx) => {
  if (!c.m) return null;
  const r = num(c.m.refundDollars);
  const cb = num(c.m.chargebackDollars);
  if (r === null && cb === null) return null;
  return (r ?? 0) + (cb ?? 0);
};
// Paid-only ratios over ad spend stay blank on $0 days, same as the
// Overview's "Not Active".
const dSpendOrNull = (c: DayCtx) => dAdSpend(c) || null;
const wSpendOrNull = (days: DayCtx[]) => sum(days.map(dAdSpend)) || null;
const sumLeads = (days: DayCtx[], pick: (c: DayCtx) => number | null) =>
  days.reduce((n, c) => n + (pick(c) ?? 0), 0) || null;
const pcnDays = (days: DayCtx[]) => days.filter((c) => c.pcnTotal > 0);
// Connection rate by source only counts days after the tags existed.
const dConnRate =
  (connected: (c: DayCtx) => number | null, leads: (c: DayCtx) => number) => (c: DayCtx) =>
    connected(c) === null ? null : safeDivide(connected(c), leads(c) || null);
const wConnRate =
  (connected: (c: DayCtx) => number | null, leads: (c: DayCtx) => number) => (days: DayCtx[]) => {
    const tracked = days.filter((c) => connected(c) !== null);
    if (tracked.length === 0) return null;
    return safeDivide(
      sum(tracked.map(connected)),
      tracked.reduce((n, c) => n + leads(c), 0) || null,
    );
  };

// Close rate by source: people closed ÷ tagged pickups, tracked days only.
const tagCloseRate =
  (source: "Paid" | "Organic", pickups: (c: DayCtx) => number | null) => (days: DayCtx[]) => {
    const tracked = days.filter((c) => pickups(c) !== null);
    if (tracked.length === 0) return null;
    return safeDivide(peopleClosedFrom(source)(tracked), sum(tracked.map(pickups)) || null);
  };

// --- individual people closed (user, 2026-12-28); offers without `closes` keep counting deals ---
const eodCloseRate = (days: DayCtx[]) => {
  const eods = days.filter((c) => c.eod).map((c) => ({ date: c.date, softwareClosed: dEodClosed(c) }));
  return safeDivide(
    peopleClosedOnEods(eods, days.flatMap((c) => c.deals ?? [])),
    sum(days.map(dPickups)) || null,
  );
};
/** People closed over some days; a buyer closed on two of them counts once. */
const peopleClosed = (days: DayCtx[]) => {
  const unlogged = days.filter((c) => !c.deals?.length);
  const people = peopleCount(days.flatMap((c) => c.deals ?? []));
  const rest = sum(unlogged.map((c) => (c.deals ? dBuyers(c) : dSalesLT(c))));
  return people === 0 ? rest : people + (rest ?? 0);
};
const peopleClosedFrom = (source: "Paid" | "Organic") => (days: DayCtx[]) => {
  if (days.some((c) => c.dealsTagged)) {
    return peopleCount(days.flatMap((c) => c.deals ?? []).filter((d) => d.source === source));
  }
  const [people, sales] = source === "Paid" ? [dBuyersPaid, dSalesLTPaid] : [dBuyersOrg, dSalesLTOrg];
  return sum(days.map((c) => (c.deals ? people(c) : sales(c))));
};
// Cash ÷ Calendly bookings of one source, tracked days only.
const dCashPerBooking = (cash: (c: DayCtx) => number | null, src: BookingSource) => (c: DayCtx) =>
  c.bk ? safeDivide(cash(c), c.bk[src].booked || null) : null;
const wCashPerBooking = (cash: (c: DayCtx) => number | null, src: BookingSource) => (days: DayCtx[]) => {
  const t = days.filter((c) => c.bk);
  return t.length ? safeDivide(sum(t.map(cash)), sum(t.map((c) => c.bk![src].booked)) || null) : null;
};
const wSum = (pick: (c: DayCtx) => number | null) => (days: DayCtx[]) => sum(days.map(pick));
const wAvg = (pick: (c: DayCtx) => number | null) => (days: DayCtx[]) => average(days.map(pick));

/** Paid cash left after fees and commissions, per ad dollar. */
const netRoas = (cash: number | null, costs: number | null | undefined, spend: number | null) =>
  cash === null || costs == null ? null : roas(cash - costs, spend);

type MetricSpec = {
  key: string;
  label: string;
  format: StatFormat;
  goal: number | null;
  goalDirection: GoalDirection | null;
  redAt?: number | null;
  day: (c: DayCtx) => number | null;
  week: (days: DayCtx[]) => number | null;
};

function buildSpecs(
  goals: Awaited<ReturnType<typeof getGoals>>,
  weekAttribution: number | null,
  // Set only for offers that score attribution day by day (Aaron).
  dayAttribution: ((date: string) => number | null) | null = null,
  netCosts: NetCosts | null = null,
): {
  emoji: string;
  title: string;
  metrics: MetricSpec[];
}[] {
  const fromM = (pick: (r: MarketingDailyMetricRow) => number | null) => (c: DayCtx) =>
    c.m ? num(pick(c.m)) : null;

  const groups: { emoji: string; title: string; metrics: MetricSpec[] }[] = [
    {
      emoji: "💰",
      title: "Leading Metrics",
      metrics: [
        {
          key: "adSpendMeta",
          label: "Ad Spend Meta",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dAdSpend,
          week: wSum(dAdSpend),
        },
        {
          key: "costPerLeadMeta",
          label: "Cost Per Lead (Meta)",
          format: "currency",
          goal: goals.costPerLeadMeta?.max ?? null,
          goalDirection: "lower",
          redAt: goals.costPerLeadMeta?.redAbove ?? null,
          // Form's typed CPL first; calculated only on days it's blank, as
          // ad spend ÷ the form's paid leads (webinar or Base44 opt-ins). The week averages the days (TYPED_RATE_KEYS).
          day: (c) =>
            (c.m ? num(c.m.costPerLeadMeta) : null) ??
            safeDivide(dAdSpend(c), dCplLeads(c) || null),
          week: (days) => average(days.map((c) => (c.m ? num(c.m.costPerLeadMeta) : null) ?? safeDivide(dAdSpend(c), dCplLeads(c) || null))),
        },
        {
          key: "cashCollectedLowTicket",
          label: "Cash Collected – Affiliate",
          format: "currency",
          goal: goals.cashCollectedLowTicket,
          goalDirection: goals.cashCollectedLowTicket === null ? null : "higher",
          day: dCashLT,
          week: wSum(dCashLT),
        },
        {
          key: "cashLtPaid",
          label: "↳ Cash Affiliate (Paid)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dCashLTPaid,
          week: wSum(dCashLTPaid),
        },
        {
          key: "cashLtOrganic",
          label: "↳ Cash Affiliate (Organic)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dCashLTOrg,
          week: wSum(dCashLTOrg),
        },
        {
          key: "cashCollectedHighTicket",
          label: "Cash Collected – High Ticket",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dCashHT,
          week: wSum(dCashHT),
        },
        {
          key: "cashHtPaid",
          label: "↳ Cash HT (Paid)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dCashHTPaid,
          week: wSum(dCashHTPaid),
        },
        {
          key: "cashHtOrganic",
          label: "↳ Cash HT (Organic)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dCashHTOrg,
          week: wSum(dCashHTOrg),
        },
        {
          key: "funnelConvPaid",
          label: "Funnel Conversion Rate (Paid)",
          format: "percent",
          goal: goals.funnelConversionRate?.min ?? null,
          goalDirection: "higher",
          day: (c) =>
            (c.m ? num(c.m.funnelConversionRatePaid) : null) ??
            safeDivide(dSalesLTPaid(c), dPaidLeads(c) || null),
          week: (days) =>
            safeDivide(
              sum(days.map(dSalesLTPaid)),
              days.reduce((n, c) => n + (dPaidLeads(c) ?? 0), 0) || null,
            ),
        },
        {
          key: "funnelConvOrganic",
          label: "Funnel Conversion Rate (Organic)",
          format: "percent",
          goal: goals.funnelConversionRate?.min ?? null,
          goalDirection: "higher",
          day: (c) =>
            (c.m ? num(c.m.funnelConversionRateOrganic) : null) ??
            safeDivide(dSalesLTOrg(c), dOrganicLeads(c) || null),
          week: (days) =>
            safeDivide(
              sum(days.map(dSalesLTOrg)),
              days.reduce((n, c) => n + (dOrganicLeads(c) ?? 0), 0) || null,
            ),
        },
        {
          key: "roasTotal",
          label: "ROAS (Paid Cash ÷ Ad Spend)",
          format: "ratio",
          goal: goals.roasTotal?.min ?? null,
          goalDirection: "higher",
          day: (c) => roas(dCashPaid(c), dAdSpend(c)),
          week: (days) => roas(sum(days.map(dCashPaid)), sum(days.map(dAdSpend))),
        },
        {
          key: "netRoas",
          label: "Net ROAS (After Fees + Commissions)",
          format: "ratio",
          goal: null,
          goalDirection: null,
          day: (c) => netRoas(dCashPaid(c), netCosts?.byDay.get(c.date), dSpendOrNull(c)),
          week: (days) => netRoas(sum(days.map(dCashPaid)), netCosts?.week, wSpendOrNull(days)),
        },
        {
          key: "cpaLowTicket",
          label: "CPA – Affiliate (Paid)",
          format: "currency",
          goal: goals.cpaLowTicket?.max ?? null,
          goalDirection: "lower",
          day: (c) => safeDivide(dAdSpend(c), dSalesLTPaid(c)),
          week: (days) => safeDivide(sum(days.map(dAdSpend)), sum(days.map(dSalesLTPaid))),
        },
        {
          key: "cacHighTicketPaid",
          label: "CAC – High Ticket (Paid)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(dSpendOrNull(c), dHtClosedPaid(c) || null),
          week: (days) => safeDivide(wSpendOrNull(days), sum(days.map(dHtClosedPaid)) || null),
        },
        {
          // Ad spend only buys paid calls (user, 2026-10-19): over the paid Calendly
          // bookings made that day. Blank where bookings aren't tracked, never all calls.
          key: "costPerCallHT",
          label: "Cost Per Call (HT, Paid)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: (c) => (c.bk ? safeDivide(dSpendOrNull(c), c.bk.Paid.booked || null) : null),
          week: (days) => {
            const t = days.filter((c) => c.bk);
            return t.length ? safeDivide(wSpendOrNull(t), sum(t.map((c) => c.bk!.Paid.booked)) || null) : null;
          },
        },
        {
          key: "cashPerOptInPaid",
          label: "Cash Collected / Opt-In (Paid)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(dCashLTPaid(c), dPaidLeads(c) || null),
          week: (days) => safeDivide(sum(days.map(dCashLTPaid)), sumLeads(days, dPaidLeads)),
        },
        {
          key: "collectedPerBookedCallHT",
          label: "Collected $ / Booked Call (HT)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(dCashHT(c), dHtBooked(c) || null),
          week: (days) => safeDivide(sum(days.map(dCashHT)), sum(days.map(dHtBooked)) || null),
        },
        {
          // HT cash by source ÷ Calendly bookings with that source (user, 2026-10-28).
          key: "collectedPerBookedCallHTPaid",
          label: "↳ Collected $ / Booked Call (HT, Paid)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dCashPerBooking(dCashHTPaid, "Paid"),
          week: wCashPerBooking(dCashHTPaid, "Paid"),
        },
        {
          key: "collectedPerBookedCallHTOrganic",
          label: "↳ Collected $ / Booked Call (HT, Organic)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dCashPerBooking(dCashHTOrg, "Organic"),
          week: wCashPerBooking(dCashHTOrg, "Organic"),
        },
        {
          key: "totalCashCollected",
          label: "Total Cash Collected",
          format: "currency",
          goal: goals.totalCashCollected,
          goalDirection: goals.totalCashCollected === null ? null : "higher",
          day: dTotalCash,
          week: wSum(dTotalCash),
        },
        {
          // Affiliate + high ticket + VIP + Bronson AI cash by source (user, 2026-10-28).
          key: "totalCashPaid",
          label: "↳ Total Cash Collected (Paid)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dCashPaid,
          week: wSum(dCashPaid),
        },
        {
          key: "totalCashOrganic",
          label: "↳ Total Cash Collected (Organic)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dCashOrg,
          week: wSum(dCashOrg),
        },
      ],
    },
    {
      emoji: "🔥",
      title: "Lead Flow",
      metrics: [
        {
          key: "optInsPaid",
          label: "Opt-Ins (Paid)",
          format: "number",
          goal: goals.optInsPaid,
          goalDirection: goals.optInsPaid === null ? null : "higher",
          day: dPaidLeads,
          week: (days) => days.reduce((n, c) => n + (dPaidLeads(c) ?? 0), 0),
        },
        {
          key: "optInsOrganic",
          label: "Opt-Ins (Organic)",
          format: "number",
          goal: goals.optInsOrganic,
          goalDirection: goals.optInsOrganic === null ? null : "higher",
          day: dOrganicLeads,
          week: (days) => days.reduce((n, c) => n + (dOrganicLeads(c) ?? 0), 0),
        },
        {
          // Same count as Opt-Ins (Organic), named for Aval's Lead Flow.
          key: "base44OptInsOrganic",
          label: "Base44 Opt-Ins (Organic)",
          format: "number",
          goal: goals.optInsOrganic,
          goalDirection: goals.optInsOrganic === null ? null : "higher",
          day: dOrganicLeads,
          week: (days) => days.reduce((n, c) => n + (dOrganicLeads(c) ?? 0), 0),
        },
        {
          key: "vslViews",
          label: "VSL Views",
          format: "number",
          goal: goals.vslViews,
          goalDirection: goals.vslViews === null ? null : "higher",
          day: fromM((r) => r.vslViews),
          week: wSum(fromM((r) => r.vslViews)),
        },
      ],
    },
    {
      emoji: "🤝",
      title: "Sales Conversion",
      metrics: [
        {
          key: "dials",
          label: "Dials",
          format: "number",
          goal: goals.dials,
          goalDirection: goals.dials === null ? null : "higher",
          day: dDials,
          week: wSum(dDials),
        },
        {
          key: "pickups",
          label: "Pickups",
          format: "number",
          goal: null,
          goalDirection: null,
          day: dPickups,
          week: wSum(dPickups),
        },
        {
          key: "pickupRate",
          label: "Pickup Rate (Pickups ÷ Dials)",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(dPickups(c), dDials(c) || null),
          week: (days) => safeDivide(sum(days.map(dPickups)), sum(days.map(dDials)) || null),
        },
        {
          key: "softwarePitched",
          label: "Software Pitched",
          format: "number",
          goal: null,
          goalDirection: null,
          day: dPitched,
          week: wSum(dPitched),
        },
        {
          key: "pitchRate",
          label: "Pitch Rate (Pitched ÷ Pickups)",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(dPitched(c), dPickups(c) || null),
          week: (days) => safeDivide(sum(days.map(dPitched)), sum(days.map(dPickups)) || null),
        },
        {
          key: "base44Signups",
          label: "Base44 Signups",
          format: "number",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.base44Signups),
          week: wSum(fromM((r) => r.base44Signups)),
        },
        {
          key: "base44Cash",
          label: "Base44 Cash",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.base44Cash),
          week: wSum(fromM((r) => r.base44Cash)),
        },
        {
          key: "salesLowTicket",
          label: "Sales – Affiliate",
          format: "number",
          goal: goals.salesLowTicket,
          goalDirection: goals.salesLowTicket === null ? null : "higher",
          day: dSalesLT,
          week: wSum(dSalesLT),
        },
        {
          key: "salesLtPaid",
          label: "↳ Sales Affiliate (Paid)",
          format: "number",
          goal: null,
          goalDirection: null,
          day: dSalesLTPaid,
          week: wSum(dSalesLTPaid),
        },
        {
          key: "salesLtOrganic",
          label: "↳ Sales Affiliate (Organic)",
          format: "number",
          goal: null,
          goalDirection: null,
          day: dSalesLTOrg,
          week: wSum(dSalesLTOrg),
        },
        {
          key: "closeRateLowTicket",
          label: "Close Rate – Affiliate",
          format: "percent",
          goal: goals.closeRateLowTicket?.min ?? null,
          goalDirection: "higher",
          // Individual people closed ÷ pickups (user, 2026-12-28). Aval still
          // uses "software closed", averaged across the days.
          day: (c) => eodCloseRate([c]),
          week: (days) =>
            days.some((c) => c.deals) ? eodCloseRate(days) : average(days.map((c) => eodCloseRate([c]))),
        },
        {
          // People closed by source ÷ pickups (1+ min calls) on leads with
          // the same GHL paid / organic tag (user, 2026-10-28). Blank before
          // tag tracking started.
          key: "closeRateLtPaid",
          label: "↳ Close Rate – Affiliate (Paid)",
          format: "percent",
          goal: goals.closeRateLowTicket?.min ?? null,
          goalDirection: "higher",
          day: (c) => tagCloseRate("Paid", (d) => d.connectedPaid)([c]),
          week: tagCloseRate("Paid", (c) => c.connectedPaid),
        },
        {
          key: "closeRateLtOrganic",
          label: "↳ Close Rate – Affiliate (Organic)",
          format: "percent",
          goal: goals.closeRateLowTicket?.min ?? null,
          goalDirection: "higher",
          day: (c) => tagCloseRate("Organic", (d) => d.connectedOrganic)([c]),
          week: tagCloseRate("Organic", (c) => c.connectedOrganic),
        },
        {
          key: "aovLowTicket",
          label: "AOV – Affiliate",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(dCashLT(c), dBuyers(c) || null),
          week: (days) => safeDivide(sum(days.map(dCashLT)), sum(days.map(dBuyers)) || null),
        },
        {
          key: "aovLtPaid",
          label: "↳ AOV – Affiliate (Paid)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(dCashLTPaid(c), dBuyersPaid(c) || null),
          week: (days) => safeDivide(sum(days.map(dCashLTPaid)), sum(days.map(dBuyersPaid)) || null),
        },
        {
          key: "aovLtOrganic",
          label: "↳ AOV – Affiliate (Organic)",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(dCashLTOrg(c), dBuyersOrg(c) || null),
          week: (days) => safeDivide(sum(days.map(dCashLTOrg)), sum(days.map(dBuyersOrg)) || null),
        },
        {
          key: "leadToCloseRate",
          label: "Lead-to-Close Rate",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(peopleClosed([c]), dLeads(c) || null),
          week: (days) =>
            safeDivide(peopleClosed(days), days.reduce((n, c) => n + dLeads(c), 0) || null),
        },
        {
          // People closed by source ÷ that source's opt-ins (user, 2026-10-28).
          key: "leadToCloseRatePaid",
          label: "↳ Lead-to-Close Rate (Paid)",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(peopleClosedFrom("Paid")([c]), dPaidLeads(c) || null),
          week: (days) => safeDivide(peopleClosedFrom("Paid")(days), sumLeads(days, dPaidLeads)),
        },
        {
          key: "leadToCloseRateOrganic",
          label: "↳ Lead-to-Close Rate (Organic)",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(peopleClosedFrom("Organic")([c]), dOrganicLeads(c) || null),
          week: (days) => safeDivide(peopleClosedFrom("Organic")(days), sumLeads(days, dOrganicLeads)),
        },
        {
          key: "yearlyShare",
          label: "Yearly Split % (Affiliate PCN)",
          format: "percent",
          goal: goals.yearlyShare?.min ?? null,
          goalDirection: "higher",
          day: (c) => (c.pcnTotal > 0 ? c.pcnYearly / c.pcnTotal : null),
          week: (days) => {
            const d = pcnDays(days);
            const total = d.reduce((n, c) => n + c.pcnTotal, 0);
            return total > 0 ? d.reduce((n, c) => n + c.pcnYearly, 0) / total : null;
          },
        },
      ],
    },
    {
      emoji: "🎯",
      title: "High Ticket",
      metrics: [
        {
          key: "htCallsBooked",
          label: "Calls Booked (Calendar)",
          format: "number",
          goal: null,
          goalDirection: null,
          day: dHtBooked,
          week: wSum(dHtBooked),
        },
        {
          key: "htCallsShowed",
          label: "Calls Showed",
          format: "number",
          goal: null,
          goalDirection: null,
          day: dHtShowed,
          week: wSum(dHtShowed),
        },
        {
          key: "htShowRate",
          label: "Show Rate",
          format: "percent",
          goal: goals.showRate?.min ?? null,
          goalDirection: "higher",
          day: (c) => safeDivide(dHtShowed(c), dHtBooked(c)),
          week: (days) => safeDivide(sum(days.map(dHtShowed)), sum(days.map(dHtBooked))),
        },
        {
          key: "htDealsClosed",
          label: "High Ticket Deals Closed",
          format: "number",
          goal: null,
          goalDirection: null,
          day: dHtClosed,
          week: wSum(dHtClosed),
        },
        {
          key: "htClosedPaid",
          label: "↳ High Ticket Deals Closed (Paid)",
          format: "number",
          goal: null,
          goalDirection: null,
          day: dHtClosedPaid,
          week: wSum(dHtClosedPaid),
        },
        {
          key: "htClosedOrganic",
          label: "↳ High Ticket Deals Closed (Organic)",
          format: "number",
          goal: null,
          goalDirection: null,
          day: dHtClosedOrg,
          week: wSum(dHtClosedOrg),
        },
        {
          key: "htCloseRate",
          label: "High Ticket Close Rate",
          format: "percent",
          goal: goals.highTicketCloseRate?.min ?? null,
          goalDirection: "higher",
          day: (c) => safeDivide(dHtClosed(c), dHtShowed(c)),
          week: (days) => safeDivide(sum(days.map(dHtClosed)), sum(days.map(dHtShowed))),
        },
        {
          key: "htBookingRateFromLt",
          label: "HT Booking Rate (from Affiliate)",
          format: "percent",
          goal: goals.htBookingRateFromLt?.min ?? null,
          goalDirection: goals.htBookingRateFromLt ? "higher" : null,
          // Affiliate EOD new high ticket calls booked ÷ Affiliate EOD software
          // closes (client definition, 2026-10-25).
          day: (c) => safeDivide(dNewHtBooked(c), dEodClosed(c) || null),
          week: (days) => safeDivide(sum(days.map(dNewHtBooked)), sum(days.map(dEodClosed)) || null),
        },
        {
          key: "aovHighTicket",
          label: "AOV – High Ticket",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(dCashHT(c), dHtClosed(c) || null),
          week: (days) => safeDivide(sum(days.map(dCashHT)), sum(days.map(dHtClosed)) || null),
        },
        {
          key: "revenueHighTicket",
          label: "Revenue – High Ticket",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dRevenueHT,
          week: wSum(dRevenueHT),
        },
      ],
    },
    {
      emoji: "🚩",
      title: "Marketing Metrics",
      metrics: [
        {
          key: "landingPageConnectRate",
          label: "Landing Page Connect Rate",
          format: "percent",
          goal: goals.landingPageConnectRate?.min ?? null,
          goalDirection: "higher",
          redAt: goals.landingPageConnectRate?.redBelow ?? null,
          day: fromM((r) => r.landingPageConnectRate),
          week: wAvg(fromM((r) => r.landingPageConnectRate)),
        },
        {
          key: "optInRate",
          label: "Opt-In Rate (Paid)",
          format: "percent",
          goal: goals.optInRate?.min ?? null,
          goalDirection: "higher",
          redAt: goals.optInRate?.redBelow ?? null,
          // Paid-lead count: Leads table, falling back to the Marketing
          // Daily Metrics "Opt ins (Paid)" count. VSL Views has no other
          // source, so it's still the form value.
          day: (c) =>
            (c.m ? num(c.m.optInRate) : null) ??
            safeDivide(dPaidLeads(c), (c.m ? num(c.m.vslViews) : null) || null),
          // Only days with VSL views count, so pre-VSL days can't inflate it.
          week: (days) => {
            const vslDays = days.filter((c) => (c.m ? (num(c.m.vslViews) ?? 0) : 0) > 0);
            return safeDivide(
              vslDays.reduce((n, c) => n + (dPaidLeads(c) ?? 0), 0),
              sum(vslDays.map(fromM((r) => r.vslViews))),
            );
          },
        },
        {
          key: "vslPlayRate",
          label: "VSL Play Rate (Paid)",
          format: "percent",
          goal: goals.vslPlayRate?.min ?? null,
          goalDirection: "higher",
          day: fromM((r) => r.vslPlayRate),
          // Weighted by views, same as the Overview card.
          // Falls back to the plain average when the form has rates but no views.
          week: (days) =>
            vslTotals(days.flatMap((c) => (c.m ? [c.m] : []))).vslPlayRate ??
            average(days.map(fromM((r) => r.vslPlayRate))),
        },
        {
          key: "vslEngagementRate",
          label: "VSL Engagement Rate (Paid)",
          format: "percent",
          goal: goals.vslEngagementRate?.min ?? null,
          goalDirection: "higher",
          day: fromM((r) => r.vslEngagementRate),
          // Weighted by plays, same as the Overview card.
          week: (days) =>
            vslTotals(days.flatMap((c) => (c.m ? [c.m] : []))).vslEngagementRate ??
            average(days.map(fromM((r) => r.vslEngagementRate))),
        },
        {
          key: "htVslViews",
          label: "High Ticket VSL Views",
          format: "number",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.htVslViews),
          week: wSum(fromM((r) => r.htVslViews)),
        },
        {
          key: "htVslPlayRate",
          label: "High Ticket VSL Play Rate",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.htVslPlayRate),
          // Weighted by views: plays ÷ views across the week.
          week: (days) =>
            safeDivide(sum(days.map(fromM((r) => r.htVslPlays))), sum(days.map(fromM((r) => r.htVslViews))) || null),
        },
        {
          key: "htVslEngagementRate",
          label: "High Ticket VSL Engagement Rate",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.htVslEngagementRate),
          // Weighted by plays.
          week: (days) => {
            const played = days.flatMap((c) =>
              c.m && num(c.m.htVslEngagementRate) !== null && (num(c.m.htVslPlays) ?? 0) > 0 ? [c.m] : []
            );
            return safeDivide(
              sum(played.map((r) => (r.htVslEngagementRate as number) * (r.htVslPlays as number))),
              sum(played.map((r) => r.htVslPlays)) || null,
            );
          },
        },
      ],
    },
    {
      emoji: "🎥",
      title: "Webinar",
      metrics: [
        {
          key: "webinarOptInsPaid",
          label: "Webinar Opt-Ins (Paid)",
          format: "number",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.webinarOptInsPaid),
          week: wSum(fromM((r) => r.webinarOptInsPaid)),
        },
        {
          key: "webinarOptInsOrganic",
          label: "Webinar Opt-Ins (Organic)",
          format: "number",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.webinarOptInsOrganic),
          week: wSum(fromM((r) => r.webinarOptInsOrganic)),
        },
        {
          key: "webinarOptInRate",
          label: "Webinar Opt-In Rate",
          format: "percent",
          goal: goals.webinarOptInRate?.min ?? null,
          goalDirection: goals.webinarOptInRate ? "higher" : null,
          redAt: goals.webinarOptInRate?.redBelow ?? null,
          day: fromM((r) => r.webinarOptInRate),
          week: wAvg(fromM((r) => r.webinarOptInRate)),
        },
        {
          key: "vipPurchases",
          label: "VIP Purchases",
          format: "number",
          goal: null,
          goalDirection: null,
          day: dVipPurchases,
          week: wSum(dVipPurchases),
        },
        {
          key: "vipCash",
          label: "VIP Cash",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dVipCash,
          week: wSum(dVipCash),
        },
        {
          key: "vipTakeRatePaid",
          label: "Take Rate (Paid)",
          format: "percent",
          goal: goals.vipTakeRate?.min ?? null,
          goalDirection: goals.vipTakeRate ? "higher" : null,
          redAt: goals.vipTakeRate?.redBelow ?? null,
          day: (c) => safeDivide(dVipPurchasesPaid(c), dWebinarOptInsPaid(c) || null),
          week: (days) => safeDivide(sum(days.map(dVipPurchasesPaid)), sum(days.map(dWebinarOptInsPaid)) || null),
        },
        {
          key: "vipTakeRateOrganic",
          label: "Take Rate (Organic)",
          format: "percent",
          goal: goals.vipTakeRate?.min ?? null,
          goalDirection: goals.vipTakeRate ? "higher" : null,
          redAt: goals.vipTakeRate?.redBelow ?? null,
          day: (c) => safeDivide(dVipPurchasesOrg(c), dWebinarOptInsOrg(c) || null),
          week: (days) => safeDivide(sum(days.map(dVipPurchasesOrg)), sum(days.map(dWebinarOptInsOrg)) || null),
        },
        {
          // self-booked leads connected ÷ self-booked calls to reach out to,
          // both from the setters' EOD (user 2026-11-10: it's the setter EOD, not affiliate).
          // Blank on days/weeks where "Self-booked calls to reach out to" is 0.
          key: "callConnectionRate",
          label: "Call Connection Rate",
          format: "percent",
          goal: goals.connectionRate?.min ?? null,
          goalDirection: "higher",
          day: (c) => safeDivide(c.eod?.sbConnected ?? null, c.eod?.sbReach || null),
          week: (days) =>
            safeDivide(
              sumLeads(days, (c) => c.eod?.sbConnected ?? null),
              sumLeads(days, (c) => c.eod?.sbReach ?? null),
            ),
        },
        {
          // Attended live ÷ registered for that session, by masterclass tag (WebinarJam).
          key: "webinarShowRatePaid",
          label: "Show Rate (Paid)",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: (c) => (c.shows ? safeDivide(c.shows.Paid.attended, c.shows.Paid.registered || null) : null),
          week: (days) => {
            const t = days.filter((c) => c.shows);
            return t.length
              ? safeDivide(sum(t.map((c) => c.shows!.Paid.attended)), sum(t.map((c) => c.shows!.Paid.registered)) || null)
              : null;
          },
        },
        {
          // Attended live ÷ registered for that session, by masterclass tag (WebinarJam).
          key: "webinarShowRateOrganic",
          label: "Show Rate (Organic)",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: (c) => (c.shows ? safeDivide(c.shows.Organic.attended, c.shows.Organic.registered || null) : null),
          week: (days) => {
            const t = days.filter((c) => c.shows);
            return t.length
              ? safeDivide(sum(t.map((c) => c.shows!.Organic.attended)), sum(t.map((c) => c.shows!.Organic.registered)) || null)
              : null;
          },
        },
        // Bronson (user, 2026-10-19): Calendly bookings by the lead's masterclass
        // paid / organic tag; booking rate over registrants who stayed until the pitch, and
        // connected = a 1+ min GHL call between booking and the call (automatic).
        {
          key: "callsPaidBooked",
          label: "Calls Booked (Paid)",
          format: "number",
          goal: null,
          goalDirection: null,
          day: (c) => (c.bk ? c.bk.Paid.booked : null),
          week: (days) => (days.some((c) => c.bk) ? sum(days.map((c) => (c.bk ? c.bk.Paid.booked : null))) : null),
        },
        {
          key: "bookingRatePaid",
          label: "Booking Rate (Paid)",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: (c) => (c.bk && c.stayed ? safeDivide(c.bk.Paid.booked, c.stayed.Paid || null) : null),
          week: (days) => {
            const t = days.filter((c) => c.bk && c.stayed);
            return t.length
              ? safeDivide(sum(t.map((c) => c.bk!.Paid.booked)), sum(t.map((c) => c.stayed!.Paid)) || null)
              : null;
          },
        },
        {
          key: "bookedConnRatePaid",
          label: "Connection Rate (Paid)",
          format: "percent",
          goal: goals.connectionRate?.min ?? null,
          goalDirection: "higher",
          day: (c) => (c.bk ? safeDivide(c.bk.Paid.connected, c.bk.Paid.connectable || null) : null),
          week: (days) => {
            const t = days.filter((c) => c.bk);
            return t.length ? safeDivide(sum(t.map((c) => c.bk!.Paid.connected)), sum(t.map((c) => c.bk!.Paid.connectable)) || null) : null;
          },
        },
        {
          key: "callsOrganicBooked",
          label: "Calls Booked (Organic)",
          format: "number",
          goal: null,
          goalDirection: null,
          day: (c) => (c.bk ? c.bk.Organic.booked : null),
          week: (days) => (days.some((c) => c.bk) ? sum(days.map((c) => (c.bk ? c.bk.Organic.booked : null))) : null),
        },
        {
          key: "bookingRateOrganic",
          label: "Booking Rate (Organic)",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: (c) => (c.bk && c.stayed ? safeDivide(c.bk.Organic.booked, c.stayed.Organic || null) : null),
          week: (days) => {
            const t = days.filter((c) => c.bk && c.stayed);
            return t.length
              ? safeDivide(sum(t.map((c) => c.bk!.Organic.booked)), sum(t.map((c) => c.stayed!.Organic)) || null)
              : null;
          },
        },
        {
          key: "bookedConnRateOrganic",
          label: "Connection Rate (Organic)",
          format: "percent",
          goal: goals.connectionRate?.min ?? null,
          goalDirection: "higher",
          day: (c) => (c.bk ? safeDivide(c.bk.Organic.connected, c.bk.Organic.connectable || null) : null),
          week: (days) => {
            const t = days.filter((c) => c.bk);
            return t.length ? safeDivide(sum(t.map((c) => c.bk!.Organic.connected)), sum(t.map((c) => c.bk!.Organic.connectable)) || null) : null;
          },
        },
        {
          key: "hookRate",
          label: "Hook Rate",
          format: "percent",
          goal: goals.hookRate?.min ?? null,
          goalDirection: goals.hookRate ? "higher" : null,
          redAt: goals.hookRate?.redBelow ?? null,
          day: fromM((r) => r.hookRate),
          week: wAvg(fromM((r) => r.hookRate)),
        },
        {
          key: "holdRate",
          label: "Hold Rate",
          format: "percent",
          goal: goals.holdRate?.min ?? null,
          goalDirection: goals.holdRate ? "higher" : null,
          redAt: goals.holdRate?.redBelow ?? null,
          day: fromM((r) => r.holdRate),
          week: wAvg(fromM((r) => r.holdRate)),
        },
        {
          key: "linkClickThroughRate",
          label: "Link Click-Through Rate",
          format: "percent",
          goal: goals.linkClickThroughRate?.min ?? null,
          goalDirection: goals.linkClickThroughRate ? "higher" : null,
          redAt: goals.linkClickThroughRate?.redBelow ?? null,
          day: fromM((r) => r.linkClickThroughRate),
          week: wAvg(fromM((r) => r.linkClickThroughRate)),
        },
        {
          key: "costPerLinkClick",
          label: "Cost Per Link Click",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.costPerLinkClick),
          week: wAvg(fromM((r) => r.costPerLinkClick)),
        },
        {
          key: "cpm",
          label: "CPM",
          format: "currency",
          goal: goals.cpm?.max ?? null,
          goalDirection: goals.cpm ? "lower" : null,
          redAt: goals.cpm?.redAbove ?? null,
          day: fromM((r) => r.cpm),
          week: wAvg(fromM((r) => r.cpm)),
        },
        {
          key: "adFrequency",
          label: "Frequency",
          format: "number",
          goal: goals.adFrequency?.max ?? null,
          goalDirection: goals.adFrequency ? "lower" : null,
          redAt: goals.adFrequency?.redAbove ?? null,
          day: fromM((r) => r.adFrequency),
          week: wAvg(fromM((r) => r.adFrequency)),
        },
        {
          key: "webinarShowRate",
          label: "Webinar Show Rate",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.webinarShowRate),
          week: wAvg(fromM((r) => r.webinarShowRate)),
        },
        {
          key: "liveAttendees",
          label: "Live Attendees",
          format: "number",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.liveAttendees),
          week: wSum(fromM((r) => r.liveAttendees)),
        },
        {
          key: "liveAttendeesAtPitch",
          label: "Live Attendees At Pitch",
          format: "number",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.liveAttendeesAtPitch),
          week: wSum(fromM((r) => r.liveAttendeesAtPitch)),
        },
        {
          key: "retentionRateUntilPitch",
          label: "Retention Rate Until Pitch",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.retentionRateUntilPitch),
          week: wAvg(fromM((r) => r.retentionRateUntilPitch)),
        },
        {
          key: "webinarBookingRate",
          label: "Webinar Booking Rate",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: fromM((r) => r.webinarBookingRate),
          week: wAvg(fromM((r) => r.webinarBookingRate)),
        },
      ],
    },
    {
      emoji: "📊",
      title: "Backend",
      metrics: [
        {
          key: "avgSpeedToLead",
          label: "Avg. Speed to Lead",
          format: "duration",
          goal: goals.speedToLeadMinutes?.max ?? null,
          goalDirection: "lower",
          day: (c) => (c.speed ? c.speed.minutes / c.speed.called : null),
          week: (days) =>
            safeDivide(
              sum(days.map((c) => c.speed?.minutes ?? null)),
              sum(days.map((c) => c.speed?.called ?? null)),
            ),
        },
        {
          key: "connectionRate",
          label: "Connection Rate (Pickups vs Opt-Ins)",
          format: "percent",
          goal: goals.connectionRate?.min ?? null,
          goalDirection: "higher",
          day: (c) =>
            c.conn
              ? safeDivide(c.conn.total.connected, c.conn.total.leads || null)
              : ((c.m ? num(c.m.connectionRate) : null) ?? safeDivide(dPickups(c), dLeads(c) || null)),
          week: (days) =>
            safeDivide(
              sum(days.map((c) => (c.conn ? c.conn.total.connected : dPickups(c)))),
              days.reduce((n, c) => n + (c.conn ? c.conn.total.leads : dLeads(c)), 0) || null,
            ),
        },
        {
          // Low ticket buyers, by the day they bought (Bronson).
          key: "connectionRateBuyers",
          label: "↳ Connection Rate (Buyers)",
          format: "percent",
          goal: goals.connectionRate?.min ?? null,
          goalDirection: "higher",
          day: (c) => (c.conn ? safeDivide(c.conn.buyers.connected, c.conn.buyers.leads || null) : null),
          week: (days) => safeDivide(sum(days.map((c) => c.conn?.buyers.connected ?? null)), sum(days.map((c) => c.conn?.buyers.leads ?? null)) || null),
        },
        {
          key: "connectionRatePaid",
          label: "↳ Connection Rate (Paid)",
          format: "percent",
          goal: goals.connectionRate?.min ?? null,
          goalDirection: "higher",
          day: dConnRate(
            (c) => (c.conn ? c.conn.paidOptIns.connected : c.connectedPaid),
            (c) => (c.conn ? c.conn.paidOptIns.leads : (dPaidLeads(c) ?? 0)),
          ),
          week: wConnRate(
            (c) => (c.conn ? c.conn.paidOptIns.connected : c.connectedPaid),
            (c) => (c.conn ? c.conn.paidOptIns.leads : (dPaidLeads(c) ?? 0)),
          ),
        },
        {
          key: "connectionRateOrganic",
          label: "↳ Connection Rate (Organic)",
          format: "percent",
          goal: goals.connectionRate?.min ?? null,
          goalDirection: "higher",
          day: dConnRate(
            (c) => (c.conn ? c.conn.organic.connected : c.connectedOrganic),
            (c) => (c.conn ? c.conn.organic.leads : (dOrganicLeads(c) ?? 0)),
          ),
          week: wConnRate(
            (c) => (c.conn ? c.conn.organic.connected : c.connectedOrganic),
            (c) => (c.conn ? c.conn.organic.leads : (dOrganicLeads(c) ?? 0)),
          ),
        },
        {
          key: "attributionRate",
          label: dayAttribution ? "Attribution Rate" : "Attribution Rate (week only)",
          format: "percent",
          goal: goals.attributionRate?.min ?? null,
          goalDirection: "higher",
          // Portal purchases can land on their own schedule, so most offers
          // only score the week total. Aaron's portal days are Eastern, same
          // as the PCNs, so Aaron also scores each day.
          day: (c) => (dayAttribution ? dayAttribution(c.date) : null),
          week: () => weekAttribution,
        },
        {
          key: "refundChargebackDollars",
          label: "Refund + Chargeback $",
          format: "currency",
          goal: null,
          goalDirection: null,
          day: dRefundCb,
          week: wSum(dRefundCb),
        },
        {
          key: "refundChargebackRate",
          label: "Refund / Chargeback Rate",
          format: "percent",
          goal: null,
          goalDirection: null,
          day: (c) => safeDivide(dRefundCb(c), dTotalCash(c) || null),
          week: (days) => safeDivide(sum(days.map(dRefundCb)), sum(days.map(dTotalCash)) || null),
        },
      ],
    },
  ];

  // Rows whose day cell is the rate the team typed into the Marketing Daily
  // Metrics form (calculated only when a day has none typed). Their week
  // total is the plain average of the day cells shown, so it always matches
  // the days next to it instead of being recalculated from other tables.
  return groups.map((g) => ({
    ...g,
    metrics: g.metrics.map((spec) =>
      TYPED_RATE_KEYS.has(spec.key)
        ? { ...spec, week: (days: DayCtx[]) => average(days.map(spec.day)) }
        : spec
    ),
  }));
}

const TYPED_RATE_KEYS = new Set([
  "costPerLeadMeta",
  "funnelConvPaid",
  "funnelConvOrganic",
  "optInRate",
  "connectionRate",
]);

/**
 * Display order, mirroring the Overview dashboard's tiers, with a Hierarchy
 * section on top for the numbers checked first. Metric definitions live in
 * buildSpecs; this only decides where each one shows up.
 */
/**
 * `labels` renames a row in this layout only (same data, offer-specific wording).
 * `showFrom` hides a row until that Eastern date.
 */
export type ScorecardLayout = {
  emoji: string;
  title: string;
  keys: string[];
  labels?: Record<string, string>;
  showFrom?: Record<string, string>;
}[];

const SCORECARD_LAYOUT: ScorecardLayout = [
  {
    emoji: "👑",
    title: "Hierarchy",
    keys: [
      "adSpendMeta",
      "costPerLeadMeta",
      "totalCashCollected",
      "cashCollectedLowTicket",
      "cashLtPaid",
      "cashLtOrganic",
      "cashCollectedHighTicket",
      "cashHtPaid",
      "cashHtOrganic",
      "roasTotal",
      "cpaLowTicket",
    ],
  },
  {
    emoji: "🔥",
    title: "Lead Flow",
    keys: ["optInsPaid", "optInsOrganic", "vslViews", "optInRate"],
  },
  {
    emoji: "🎥",
    title: "Webinar",
    keys: [
      "webinarOptInsPaid",
      "webinarOptInsOrganic",
      "webinarOptInRate",
      "vipPurchases",
      "vipCash",
      "vipTakeRatePaid",
      "vipTakeRateOrganic",
      "hookRate",
      "holdRate",
      "linkClickThroughRate",
      "costPerLinkClick",
      "cpm",
      "adFrequency",
    ],
  },
  {
    emoji: "🤝",
    title: "Front-End Sales Conversion",
    keys: [
      "dials",
      "pickups",
      "pickupRate",
      "softwarePitched",
      "pitchRate",
      "salesLowTicket",
      "salesLtPaid",
      "salesLtOrganic",
      "closeRateLowTicket",
      "aovLowTicket",
      "connectionRate",
      "connectionRatePaid",
      "connectionRateOrganic",
    ],
  },
  {
    emoji: "🎯",
    title: "High-Ticket Backend",
    keys: [
      "htCallsBooked",
      "htCallsShowed",
      "htShowRate",
      "htDealsClosed",
      "htCloseRate",
      "htBookingRateFromLt",
      "aovHighTicket",
      "revenueHighTicket",
    ],
  },
  {
    emoji: "💰",
    title: "Unit Economics",
    keys: [
      "cacHighTicketPaid",
      "costPerCallHT",
      "leadToCloseRate",
      "cashPerOptInPaid",
      "collectedPerBookedCallHT",
    ],
  },
  {
    emoji: "🚩",
    title: "Funnel & Marketing Health",
    keys: [
      "landingPageConnectRate",
      "vslPlayRate",
      "vslEngagementRate",
      "funnelConvPaid",
      "funnelConvOrganic",
    ],
  },
  {
    emoji: "📊",
    title: "Attribution & Refunds",
    keys: ["attributionRate", "yearlyShare", "refundChargebackDollars", "refundChargebackRate"],
  },
];

/**
 * Aval's scorecard: all affiliate rows, paid and organic, are back (user,
 * 2026-10-22: paid opt-ins, paid connection rate, CPA – Affiliate, funnel conversion). The
 * live webinar form fields join the Webinar section and the VSL rows track
 * the high ticket VSL on /apply.
 * Sections are one per funnel (user, 2026-10-16): General, Affiliate,
 * Webinar, VSL (High Ticket).
 */
export const AVAL_SCORECARD_LAYOUT: ScorecardLayout = [
  {
    emoji: "💰",
    title: "General",
    keys: [
      "totalCashCollected",
      "totalCashPaid",
      "totalCashOrganic",
      "adSpendMeta",
      "roasTotal",
      "costPerLeadMeta",
    ],
  },
  {
    emoji: "🤝",
    title: "Affiliate",
    keys: [
      "optInsPaid",
      "base44OptInsOrganic",
      "vslViews",
      "vslPlayRate",
      "vslEngagementRate",
      "optInRate",
      "dials",
      "pickups",
      "pickupRate",
      "connectionRate",
      "connectionRatePaid",
      "connectionRateOrganic",
      "softwarePitched",
      "pitchRate",
      "salesLowTicket",
      "salesLtPaid",
      "salesLtOrganic",
      "closeRateLowTicket",
      "closeRateLtPaid",
      "closeRateLtOrganic",
      "aovLowTicket",
      "aovLtPaid",
      "aovLtOrganic",
      "leadToCloseRate",
      "leadToCloseRatePaid",
      "leadToCloseRateOrganic",
      "funnelConvPaid",
      "funnelConvOrganic",
      "cashCollectedLowTicket",
      "cashLtPaid",
      "cashLtOrganic",
      "cashPerOptInPaid",
      "cpaLowTicket",
      "yearlyShare",
      "attributionRate",
      "htBookingRateFromLt",
    ],
  },
  {
    emoji: "🎥",
    title: "Webinar",
    keys: [
      "webinarOptInsPaid",
      "webinarOptInsOrganic",
      "webinarOptInRate",
      "webinarShowRate",
      "webinarShowRatePaid",
      "webinarShowRateOrganic",
      "liveAttendees",
      "liveAttendeesAtPitch",
      "retentionRateUntilPitch",
      "webinarBookingRate",
      "bookingRatePaid",
      "bookingRateOrganic",
      "vipPurchases",
      "vipCash",
      "vipTakeRatePaid",
      "vipTakeRateOrganic",
      "hookRate",
      "holdRate",
      "linkClickThroughRate",
      "costPerLinkClick",
      "cpm",
      "adFrequency",
    ],
    labels: {
      webinarShowRatePaid: "↳ Webinar Show Rate (Paid)",
      webinarShowRateOrganic: "↳ Webinar Show Rate (Organic)",
      bookingRatePaid: "↳ Webinar Booking Rate (Paid)",
      bookingRateOrganic: "↳ Webinar Booking Rate (Organic)",
    },
  },
  {
    emoji: "🎯",
    title: "VSL (High Ticket)",
    keys: [
      "landingPageConnectRate",
      "htVslViews",
      "htVslPlayRate",
      "htVslEngagementRate",
      "htCallsBooked",
      "callsPaidBooked",
      "bookedConnRatePaid",
      "callsOrganicBooked",
      "bookedConnRateOrganic",
      "htCallsShowed",
      "htShowRate",
      "htDealsClosed",
      "htClosedPaid",
      "htClosedOrganic",
      "htCloseRate",
      "aovHighTicket",
      "revenueHighTicket",
      "cashCollectedHighTicket",
      "cashHtPaid",
      "cashHtOrganic",
      "cacHighTicketPaid",
      "costPerCallHT",
      "collectedPerBookedCallHT",
      "collectedPerBookedCallHTPaid",
      "collectedPerBookedCallHTOrganic",
    ],
    // Booking-source rows only see masterclass Calendly bookings, a fraction of
    // HT calls; held back until next month (user, 2026-10-28).
    showFrom: {
      callsPaidBooked: "2026-11-01",
      bookedConnRatePaid: "2026-11-01",
      callsOrganicBooked: "2026-11-01",
      bookedConnRateOrganic: "2026-11-01",
      collectedPerBookedCallHTPaid: "2026-11-01",
      collectedPerBookedCallHTOrganic: "2026-11-01",
    },
    labels: {
      callsPaidBooked: "↳ Calls Booked (Paid, Masterclass Calendly)",
      bookedConnRatePaid: "↳ Booked Call Connection Rate (Paid)",
      callsOrganicBooked: "↳ Calls Booked (Organic, Masterclass Calendly)",
      bookedConnRateOrganic: "↳ Booked Call Connection Rate (Organic)",
    },
  },
];

/** Aval's pacing rows: paid and organic affiliate opt-ins, CPA – Affiliate. */
export const AVAL_PACING_ROWS = {
  totals: [
    "totalCashCollected",
    "cashCollectedLowTicket",
    "cashLtPaid",
    "cashLtOrganic",
    "cashCollectedHighTicket",
    "cashHtPaid",
    "cashHtOrganic",
    "adSpendMeta",
    "optInsPaid",
    "base44OptInsOrganic",
    "salesLowTicket",
    "htCallsBooked",
    "htDealsClosed",
  ],
  rates: ["roasTotal", "costPerLeadMeta", "cpaLowTicket"],
};

const USA_LABELS = {
  yearlyShare: "Yearly Split % (Base44)",
  connectionRate: "Connection Rate (USA, 1+ min call)",
  connectionRateBuyers: "↳ Connection Rate USA (Buyers, Paid)",
  connectionRatePaid: "↳ Connection Rate USA (Opt-Ins, Paid)",
  connectionRateOrganic: "↳ Connection Rate USA (Opt-Ins, Organic)",
};

/**
 * Aaron's scorecard (Remote Sales HQ): no webinar. Free course opt-in -> Base44
 * affiliate (monthly / yearly) -> high ticket VSL and call. Same rows as
 * Aval minus the Webinar section; the ad rows get their own section.
 */
export const AARON_SCORECARD_LAYOUT: ScorecardLayout = [
  {
    emoji: "💰",
    title: "General",
    keys: [
      "totalCashCollected",
      "totalCashPaid",
      "totalCashOrganic",
      "adSpendMeta",
      "roasTotal",
      "netRoas",
      "costPerLeadMeta",
    ],
  },
  {
    emoji: "🤝",
    title: "Affiliate",
    keys: [
      "optInsPaid",
      "base44OptInsOrganic",
      "vslViews",
      "vslPlayRate",
      "vslEngagementRate",
      "optInRate",
      "avgSpeedToLead",
      "dials",
      "pickups",
      "pickupRate",
      "connectionRate",
      "connectionRateBuyers",
      "connectionRatePaid",
      "connectionRateOrganic",
      "softwarePitched",
      "pitchRate",
      "base44Signups",
      "salesLowTicket",
      "salesLtPaid",
      "salesLtOrganic",
      "closeRateLowTicket",
      "closeRateLtPaid",
      "closeRateLtOrganic",
      "aovLowTicket",
      "aovLtPaid",
      "aovLtOrganic",
      "funnelConvPaid",
      "funnelConvOrganic",
      "base44Cash",
      "cashCollectedLowTicket",
      "cashLtPaid",
      "cashLtOrganic",
      "cashPerOptInPaid",
      "cpaLowTicket",
      "yearlyShare",
      "attributionRate",
      "htBookingRateFromLt",
    ],
    labels: USA_LABELS,
  },
  {
    emoji: "📣",
    title: "Ads",
    keys: ["hookRate", "holdRate", "linkClickThroughRate", "costPerLinkClick", "cpm", "adFrequency"],
  },
  {
    emoji: "🎯",
    title: "VSL (High Ticket)",
    keys: [
      "landingPageConnectRate",
      "htVslViews",
      "htVslPlayRate",
      "htVslEngagementRate",
      "htCallsBooked",
      "callsPaidBooked",
      "bookedConnRatePaid",
      "callsOrganicBooked",
      "bookedConnRateOrganic",
      "htCallsShowed",
      "htShowRate",
      "htDealsClosed",
      "htClosedPaid",
      "htClosedOrganic",
      "htCloseRate",
      "aovHighTicket",
      "revenueHighTicket",
      "cashCollectedHighTicket",
      "cashHtPaid",
      "cashHtOrganic",
      "cacHighTicketPaid",
      "costPerCallHT",
      "collectedPerBookedCallHT",
      "collectedPerBookedCallHTPaid",
      "collectedPerBookedCallHTOrganic",
    ],
    labels: {
      callsPaidBooked: "↳ Calls Booked (Paid, Calendly)",
      bookedConnRatePaid: "↳ Booked Call Connection Rate (Paid)",
      callsOrganicBooked: "↳ Calls Booked (Organic, Calendly)",
      bookedConnRateOrganic: "↳ Booked Call Connection Rate (Organic)",
    },
  },
];

/** Aaron's pacing rows: same as Aval's. */
export const AARON_PACING_ROWS = {
  totals: [
    "totalCashCollected",
    "cashCollectedLowTicket",
    "cashLtPaid",
    "cashLtOrganic",
    "cashCollectedHighTicket",
    "cashHtPaid",
    "cashHtOrganic",
    "adSpendMeta",
    "optInsPaid",
    "base44OptInsOrganic",
    "salesLowTicket",
    "htCallsBooked",
    "htDealsClosed",
  ],
  rates: ["roasTotal", "costPerLeadMeta", "cpaLowTicket"],
};

/**
 * Bronson's scorecard (user, 2026-12-27): webinars are off and he only runs
 * low ticket (Base44) -> high ticket, so it's Aaron's rows without the VSL
 * ones (Bronson's opt-in page and application have no tracked VSL).
 */
const isVslRow = (key: string) => /vsl/i.test(key);
export const BRONSON_SCORECARD_LAYOUT: ScorecardLayout = AARON_SCORECARD_LAYOUT.map((g) => ({
  ...g,
  title: g.title === "VSL (High Ticket)" ? "High Ticket" : g.title,
  keys: g.keys.filter((k) => !isVslRow(k)),
}));

/** Bronson's pacing rows: same as Aaron's. */
export const BRONSON_PACING_ROWS = AARON_PACING_ROWS;

const CASH_KEYS = new Set([
  "totalCashCollected",
  "cashCollectedLowTicket",
  "cashLtPaid",
  "cashLtOrganic",
  "base44Cash",
  "cashCollectedHighTicket",
  "cashHtPaid",
  "cashHtOrganic",
  "cashPerOptInPaid",
  "collectedPerBookedCallHT",
]);

const emptyDay = (date: string): DayCtx => ({
  date,
  paidLeads: 0,
  organicLeads: 0,
  pcnTotal: 0,
  pcnYearly: 0,
  connectedPaid: null,
  connectedOrganic: null,
  bk: null,
  stayed: null,
  shows: null,
});

/** Rolls every source up per Eastern day; returns a lookup for one day's inputs. */
function indexDays(
  allMarketing: MarketingDailyMetricRow[],
  allLeads: LeadRow[],
  allEod: BronsonAffiliateEodRow[],
  allCloser: BronsonEodCloserRow[],
  extras: ScorecardExtras
): (date: string) => DayCtx {
  const byDate = new Map(allMarketing.filter((r) => r.date).map((r) => [r.date as string, r]));

  // Setter EOD is per-setter — roll every setter's row up per day.
  const eodByDate = new Map<string, EodDay>();
  for (const r of allEod) {
    const d = toEasternDateOnly(r.date);
    if (!d) continue;
    const cur = eodByDate.get(d) ?? {
      dials: null,
      pickups: null,
      pitched: null,
      closed: null,
      cashLowTicket: null,
      htBooked: null,
      htShowed: null,
      htClosed: null,
      htCash: null,
      newHtBooked: null,
      sbReach: null,
      sbConnected: null,
    };
    const add = (a: number | null, b: number | null) =>
      a === null && b === null ? null : (a ?? 0) + (b ?? 0);
    eodByDate.set(d, {
      dials: add(cur.dials, num(r.outboundDials)),
      pickups: add(cur.pickups, num(r.pickups)),
      pitched: add(cur.pitched, num(r.softwarePitched)),
      closed: add(cur.closed, num(r.softwareClosed)),
      cashLowTicket: add(cur.cashLowTicket, num(r.cashCollectedAffiliate)),
      htBooked: add(cur.htBooked, num(r.highTicketCallsOnCalendar)),
      htShowed: add(cur.htShowed, num(r.highTicketCallsShowed)),
      htClosed: add(cur.htClosed, num(r.highTicketSetClosed)),
      htCash: add(cur.htCash, num(r.cashCollectedHighTicket)),
      newHtBooked: add(cur.newHtBooked, num(r.newHighTicketCallsBooked)),
      sbReach: add(cur.sbReach, num(r.selfBookedToReachOut ?? null)),
      sbConnected: add(cur.sbConnected, num(r.selfBookedConnected ?? null)),
    });
  }

  // EOD Closer is per-closer too — roll high-ticket activity up per day.
  const closerByDate = new Map<string, CloserDay>();
  for (const r of allCloser) {
    const d = toEasternDateOnly(r.date);
    if (!d) continue;
    const cur = closerByDate.get(d) ?? {
      callsBooked: null,
      callsShowed: null,
      dealsClosed: null,
      cashHighTicket: null,
    };
    const add = (a: number | null, b: number | null) =>
      a === null && b === null ? null : (a ?? 0) + (b ?? 0);
    closerByDate.set(d, {
      callsBooked: add(cur.callsBooked, num(r.callsBooked)),
      callsShowed: add(cur.callsShowed, num(r.callsShowed)),
      dealsClosed: add(cur.dealsClosed, num(r.dealsClosed)),
      cashHighTicket: add(cur.cashHighTicket, num(r.cashCollectedHighTicket)),
    });
  }

  const paidByDate = new Map<string, number>();
  const organicByDate = new Map<string, number>();
  for (const lead of allLeads) {
    const d = toEasternDateOnly(lead.createdAt);
    if (!d) continue;
    if (isPaidSource(lead.source)) paidByDate.set(d, (paidByDate.get(d) ?? 0) + 1);
    else if (isOrganicSource(lead.source)) organicByDate.set(d, (organicByDate.get(d) ?? 0) + 1);
  }

  const pcnTotalByDate = new Map<string, number>();
  const pcnYearlyByDate = new Map<string, number>();
  for (const r of extras.pcn ?? []) {
    const d = toEasternDateOnly(r.date);
    if (!d) continue;
    pcnTotalByDate.set(d, (pcnTotalByDate.get(d) ?? 0) + 1);
    if (isYearlyPlan(r.plan)) {
      pcnYearlyByDate.set(d, (pcnYearlyByDate.get(d) ?? 0) + 1);
    }
  }

  const dealsByDate = new Map<string, ClosedDeal[]>();
  for (const d of extras.closes?.deals ?? []) dealsByDate.set(d.date, [...(dealsByDate.get(d.date) ?? []), d]);

  // One Connected Calls row per lead per day, so a row count is distinct leads.
  const connPaidByDate = new Map<string, number>();
  const connOrgByDate = new Map<string, number>();
  for (const c of extras.connected ?? []) {
    const d = toEasternDateOnly(c.date);
    if (!d) continue;
    if (isPaidSource(c.source)) connPaidByDate.set(d, (connPaidByDate.get(d) ?? 0) + 1);
    else if (isOrganicSource(c.source)) connOrgByDate.set(d, (connOrgByDate.get(d) ?? 0) + 1);
  }
  const connTracked = (date: string) =>
    !!extras.connected &&
    !!extras.connectionTrackingStart &&
    date >= extras.connectionTrackingStart &&
    (extras.connectionTracked?.(date) ?? true);

  // Bookings by the day they were made, with "connected" judged per booking.
  const bkByDate = new Map<string, Record<BookingSource, SourceBookingStats>>();
  if (extras.bookings) {
    const counted = countedBookings(extras.bookings);
    const conn = connectedBookingIds(counted, extras.connected ?? []);
    for (const b of counted) {
      if (b.source !== "Paid" && b.source !== "Organic") continue;
      const day = bkByDate.get(b.bookedDate!) ?? {
        Paid: { booked: 0, canceled: 0, connected: 0, connectable: 0 },
        Organic: { booked: 0, canceled: 0, connected: 0, connectable: 0 },
      };
      const st = day[b.source];
      st.booked += 1;
      if (b.canceled) st.canceled += 1;
      if (isConnectable(b)) {
        st.connectable += 1;
        if (conn.has(b.id)) st.connected += 1;
      }
      bkByDate.set(b.bookedDate!, day);
    }
  }
  const zeroBk = (): Record<BookingSource, SourceBookingStats> => ({
    Paid: { booked: 0, canceled: 0, connected: 0, connectable: 0 },
    Organic: { booked: 0, canceled: 0, connected: 0, connectable: 0 },
  });

  // Grouped by the Eastern day the lead opted in, like the Sales Team tab.
  const speedByDate = new Map<string, { minutes: number; called: number }>();
  for (const r of extras.speedToLead ?? []) {
    const d = toEasternDateOnly(r.createdAt);
    if (!d || !r.firstCallAt || r.minutesToCall === null) continue;
    const cur = speedByDate.get(d) ?? { minutes: 0, called: 0 };
    speedByDate.set(d, { minutes: cur.minutes + r.minutesToCall, called: cur.called + 1 });
  }

  return (date) => ({
    date,
    speed: speedByDate.get(date),
    m: byDate.get(date),
    eod: eodByDate.get(date),
    closer: closerByDate.get(date),
    paidLeads: extras.leadsByDay?.get(date)?.paid ?? paidByDate.get(date) ?? 0,
    organicLeads: extras.leadsByDay?.get(date)?.organic ?? organicByDate.get(date) ?? 0,
    deals: extras.closes ? (dealsByDate.get(date) ?? []) : undefined,
    dealsTagged: extras.closes?.tagged,
    pcnTotal: pcnTotalByDate.get(date) ?? 0,
    pcnYearly: pcnYearlyByDate.get(date) ?? 0,
    conn: extras.connectionByDay?.usa.get(date) ?? (extras.connectionByDay?.all.has(date) ? NO_LEADS : undefined),
    connectedPaid: extras.connectionByDay?.all.has(date)
      ? extras.connectionByDay.all.get(date)!.paid.connected
      : connTracked(date) ? (connPaidByDate.get(date) ?? 0) : null,
    connectedOrganic: extras.connectionByDay?.all.has(date)
      ? extras.connectionByDay.all.get(date)!.organic.connected
      : connTracked(date) ? (connOrgByDate.get(date) ?? 0) : null,
    bk: extras.bookings && date >= BOOKINGS_TRACKING_START ? (bkByDate.get(date) ?? zeroBk()) : null,
    stayed:
      extras.registrants && date >= BOOKINGS_TRACKING_START
        ? stayedUntilPitch(extras.registrants, (d) => d === date)
        : null,
    shows:
      extras.registrants && date >= BOOKINGS_TRACKING_START
        ? sessionShows(extras.registrants, (d) => d === date)
        : null,
  });
}

export async function buildWeeklyScorecard(
  allMarketing: MarketingDailyMetricRow[],
  allLeads: LeadRow[],
  allEod: BronsonAffiliateEodRow[],
  allCloser: BronsonEodCloserRow[],
  weekStartInput: string | null,
  now: Date = new Date(),
  goals: Awaited<ReturnType<typeof getGoals>>,
  extras: ScorecardExtras = {},
): Promise<WeeklyScorecardPayload> {
  const currentWeekStart = sundayOf(todayIso(now));
  const weekStart = weekStartInput ? sundayOf(weekStartInput) : currentWeekStart;
  const dayDates = weekDates(weekStart);
  const weekEnd = dayDates[6];

  const ctxFor = indexDays(allMarketing, allLeads, allEod, allCloser, extras);

  // Today (and anything later) is still in progress — a partial day would
  // drag the week's rates and totals off. Hold it blank until it closes;
  // it fills in the next day. Past weeks are fully complete, nothing held.
  const todayE = easternDateString(now);

  const dayCtxs: DayCtx[] = dayDates.map((date) =>
    date >= todayE ? emptyDay(date) : ctxFor(date)
  );
  const scoredDays = dayCtxs.filter((c) => c.date < todayE);

  // Attribution over the completed days of this Sun–Sat week.
  const lastScored = scoredDays.length ? scoredDays[scoredDays.length - 1].date : null;
  const weekAttribution =
    extras.attribution && lastScored
      ? computeAttributionBuckets(
          [{ key: weekStart, label: "", start: weekStart, end: lastScored }],
          extras.attribution.portal,
          extras.attribution.pcn,
          extras.attribution.brands,
          extras.attribution.dataFloor,
        )[0].rate
      : null;

  const daily = extras.attribution?.daily ? extras.attribution : null;
  const dayAttribution = daily
    ? (date: string) =>
        computeAttributionBuckets(
          [{ key: date, label: "", start: date, end: date }],
          daily.portal,
          daily.pcn,
          daily.brands,
          daily.dataFloor,
        )[0].rate
    : null;

  const specByKey = new Map(
    buildSpecs(goals, weekAttribution, dayAttribution, (await extras.netCosts?.(weekStart)) ?? null)
      .flatMap((g) => g.metrics)
      .map((spec) => [spec.key, spec])
  );
  const groups: ScorecardGroup[] = (extras.layout ?? SCORECARD_LAYOUT).map((g) => ({
    emoji: g.emoji,
    title: g.title,
    rows: g.keys
      .flatMap((key) => {
        const spec = specByKey.get(key);
        return spec ? [spec] : [];
      })
      // Offers without an affiliate portal feed have nothing to show here.
      .filter((spec) => spec.key !== "attributionRate" || !!extras.attribution)
      .filter((spec) => !g.showFrom?.[spec.key] || todayE >= g.showFrom[spec.key])
      .map((spec) => {
        const days: ScorecardCell[] = dayCtxs.map((ctx) => {
          const value = ctx.date >= todayE ? null : spec.day(ctx);
          return {
            date: ctx.date,
            value,
            status: cellStatus(value, spec.goal, spec.goalDirection, spec.redAt ?? null),
          };
        });
        const weekValue = spec.week(scoredDays);
        return {
          key: spec.key,
          label: g.labels?.[spec.key] ?? spec.label,
          format: spec.format,
          goal: spec.goal,
          goalDirection: spec.goalDirection,
          redAt: spec.redAt ?? null,
          cash: CASH_KEYS.has(spec.key),
          days,
          week: {
            value: weekValue,
            status: cellStatus(weekValue, spec.goal, spec.goalDirection, spec.redAt ?? null),
          },
        };
      }),
  }));

  return {
    weekStart,
    weekEnd,
    weekLabel: formatWeekLabel(weekStart, weekEnd),
    dayDates,
    isCurrentWeek: weekStart >= currentWeekStart,
    groups,
  };
}

// --- Pacing ---------------------------------------------------------------

export type PacingRow = {
  key: string;
  label: string;
  format: StatFormat;
  cash: boolean;
  /** "total" metrics are projected forward; "rate" metrics pace at their to-date value. */
  kind: "total" | "rate";
  toDate: number | null;
  dailyAvg: number | null;
  projected: number | null;
  goal: number | null;
  goalDirection: GoalDirection | null;
  redAt?: number | null;
  status: CellStatus;
};

export type PacingPeriod = {
  key: "month" | "week";
  label: string;
  start: string;
  end: string;
  /** Last completed day counted; null when no day of the period has closed yet. */
  through: string | null;
  daysElapsed: number;
  daysTotal: number;
  rows: PacingRow[];
};

export type PacingPayload = { periods: PacingPeriod[] };

const PACING_TOTALS = [
  "totalCashCollected",
  "cashCollectedLowTicket",
  "cashLtPaid",
  "cashLtOrganic",
  "cashCollectedHighTicket",
  "cashHtPaid",
  "cashHtOrganic",
  "adSpendMeta",
  "optInsPaid",
  "optInsOrganic",
  "salesLowTicket",
  "htCallsBooked",
  "htDealsClosed",
];
const PACING_RATES = ["roasTotal", "costPerLeadMeta", "cpaLowTicket"];

function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = isoAddDays(d, 1)) out.push(d);
  return out;
}

function lastDayOfMonth(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * Month and week (Sun–Sat) pacing: completed days so far, projected to the
 * full period at the same daily rate. Today never counts (no partial days),
 * and if yesterday's Marketing Daily Metrics form isn't in yet, yesterday
 * waits too, so a missing form doesn't read as a $0 day and sink the pace.
 */
export function buildPacing(
  allMarketing: MarketingDailyMetricRow[],
  allLeads: LeadRow[],
  allEod: BronsonAffiliateEodRow[],
  allCloser: BronsonEodCloserRow[],
  goals: Awaited<ReturnType<typeof getGoals>>,
  now: Date = new Date(),
  pacingRows: { totals: string[]; rates: string[] } = { totals: PACING_TOTALS, rates: PACING_RATES },
  closes?: ScorecardExtras["closes"],
  leadsByDay?: LeadsByDay,
): PacingPayload {
  const ctxFor = indexDays(allMarketing, allLeads, allEod, allCloser, { closes, leadsByDay });
  const specByKey = new Map(
    buildSpecs(goals, null)
      .flatMap((g) => g.metrics)
      .map((spec) => [spec.key, spec])
  );

  const today = todayIso(now);
  const yesterday = isoAddDays(today, -1);
  const formDates = new Set(allMarketing.map((r) => r.date));
  const lastClosed = formDates.has(yesterday) ? yesterday : isoAddDays(yesterday, -1);

  const monthStart = `${today.slice(0, 7)}-01`;
  const weekStart = sundayOf(today);
  const monthName = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });

  const periodDefs = [
    {
      key: "month" as const,
      label: monthName(monthStart),
      start: monthStart,
      end: lastDayOfMonth(monthStart),
    },
    {
      key: "week" as const,
      label: formatWeekLabel(weekStart, isoAddDays(weekStart, 6)),
      start: weekStart,
      end: isoAddDays(weekStart, 6),
    },
  ];

  return {
    periods: periodDefs.map((p) => {
      const through = lastClosed >= p.start ? lastClosed : null;
      const elapsed = through ? datesBetween(p.start, through).map(ctxFor) : [];
      const daysTotal = datesBetween(p.start, p.end).length;

      const rows: PacingRow[] = [...pacingRows.totals, ...pacingRows.rates].flatMap((key) => {
        const spec = specByKey.get(key);
        if (!spec) return [];
        const kind = pacingRows.rates.includes(key) ? "rate" : "total";
        const toDate = elapsed.length ? spec.week(elapsed) : null;
        const dailyAvg =
          kind === "total" && toDate !== null ? toDate / elapsed.length : null;
        const projected =
          kind === "total" ? (dailyAvg !== null ? dailyAvg * daysTotal : null) : toDate;
        return [
          {
            key,
            label: spec.label,
            format: spec.format,
            cash: CASH_KEYS.has(key),
            kind,
            toDate,
            dailyAvg,
            projected,
            goal: kind === "rate" ? spec.goal : null,
            goalDirection: kind === "rate" ? spec.goalDirection : null,
            redAt: kind === "rate" ? (spec.redAt ?? null) : null,
            status: kind === "rate" ? cellStatus(projected, spec.goal, spec.goalDirection, spec.redAt ?? null) : null,
          },
        ];
      });

      return {
        key: p.key,
        label: p.label,
        start: p.start,
        end: p.end,
        through,
        daysElapsed: elapsed.length,
        daysTotal,
        rows,
      };
    }),
  };
}
