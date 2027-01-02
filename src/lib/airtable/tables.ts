import { airtableListAll, airtableListAllIncremental } from "./client";
import { parseDateOnly, parseNumericText } from "./parse";
import { toEasternDateOnly } from "@/lib/date-range";
import { getWhopPayments } from "@/lib/bronson-whop";
import { whopCashByDay, whopCashFields, type WhopCashDay } from "@/lib/bronson-whop-cash";
import { buildLeadSourceLookup, isPaidSource, normalizeEmail } from "./lead-source-lookup";
import { rowEasternDate } from "./live-cash";
import { affiliateDay, bronsonLoggedCash } from "@/lib/affiliate-payouts";
import { HIGH_TICKET_OVER, highTicketDays, NO_HIGH_TICKET, typedTooSmall } from "@/lib/high-ticket-days";
import { cortanaData, type CortanaData, getCortanaDays } from "@/lib/cortana-data";
import { FRONT_END_FROM, frontEndCashByDay } from "@/lib/front-end-metrics";
import { BRONSON_BASE44_FROM } from "@/lib/bronson-funnel";

export type TableIds = {
  leads: string;
  marketingDailyMetrics: string;
  eodDialer: string;
  eodCloser: string;
  speedToLead: string;
  leaderboard: string;
  // "VSL Daily Stats": one row per Eastern day written hourly by the n8n VSL
  // Analytics Collector straight from VTurb (today included), so VSL numbers
  // never wait on the team's Marketing Daily Metrics form.
  vslDailyStats?: string;
  // "High Ticket VSL Daily Stats": same shape, for the high ticket VSL
  // (Aaron's /apply page). Written by the same n8n collector.
  htVslDailyStats?: string;
  // "Refunds": the offer's own refund / chargeback table, one row per day.
  // Replaces the refund columns on the Marketing Daily Metrics form.
  refunds?: string;
};

export const BRONSON_BASE_ID = "appiMw8gpaLv2WITA";

export const BRONSON_TABLE_IDS: TableIds = {
  leads: "tbl4E1VNyL7ZbTi5C",
  marketingDailyMetrics: "tblOMLyTcuhDwUZbF",
  eodDialer: "tblWm3TRktDt075ih",
  eodCloser: "tbl0xIvtCZIjemZRZ",
  // "Speed to Lead (GHL)" — fed by the n8n "Bronson · Speed to Lead
  // (GHL → Airtable)" workflow off two GHL Power Dialer workflows.
  // Replaces the old ad-ventur.com-fed "Speed to Lead" table (tblxBgJe2hpDtzUdG).
  // "Speed to Lead v2": n8n PHKXSwtfTIIaH2yB, GHL opt-ins + first human call.
  speedToLead: "tbltKRQ3AG4vbl9Yd",
  leaderboard: "tblumrfxY24tF2D8E",
  vslDailyStats: "tblXkoLdiizJoUjjD",
  refunds: "tblh2wXZJlhoOVrWi",
};

export type LeadRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  createdAt: string | null;
  cashCollected: number | null;
};

export type MarketingDailyMetricRow = {
  id: string;
  date: string | null;
  dials: number | null;
  optInsPaid: number | null;
  optInsOrganic: number | null;
  salesLowTicket: number | null;
  cashCollectedLowTicket: number | null;
  // Paid / Organic splits the team added to the form 2026-09-03.
  // The cash fields are reconciled in the getter so Paid + Organic always
  // equals the Total (see splitCash) — nothing is left unattributed.
  salesLowTicketPaid: number | null;
  salesLowTicketOrganic: number | null;
  cashCollectedLowTicketPaid: number | null;
  cashCollectedLowTicketOrganic: number | null;
  cashCollectedHighTicketPaid: number | null;
  cashCollectedHighTicketOrganic: number | null;
  funnelConversionRatePaid: number | null;
  funnelConversionRateOrganic: number | null;
  adSpendMeta: number | null;
  changesMadeToday: string | null;
  costPerLeadMeta: number | null;
  landingPageConnectRate: number | null;
  optInRate: number | null;
  /** Base44 only, from the per-software questions on the daily form (since 2026-12-24). */
  base44Signups: number | null;
  base44Cash: number | null;
  /** Unique affiliate buyers: one person can buy several tools, so fewer than sales. */
  peopleSoldPaid: number | null;
  peopleSoldOrganic: number | null;
  vslViews: number | null;
  vslPlayRate: number | null;
  vslEngagementRate: number | null;
  // VTurb unique plays; only on days covered by VSL Daily Stats.
  vslPlays: number | null;
  confirmationEmailOpenRate: number | null;
  connectionRate: number | null;
  closeRateLowTicket: number | null;
  funnelConversionRate: number | null;
  cashCollectedHighTicket: number | null;
  revenueHighTicket: number | null;
  callsBooked: number | null;
  callsShowed: number | null;
  highTicketDealsClosed: number | null;
  // Split of the same "deals closed" count, added 2026-09 alongside the
  // refund/chargeback fields below. No Organic counterpart field exists —
  // it's not needed since High Ticket Deals Closed (total) already covers it.
  highTicketDealsClosedPaid: number | null;
  highTicketDealsClosedOrganic: number | null;
  // Added 2026-09 on every offer's Marketing Daily Metrics table so refund/
  // chargeback rate can finally be tracked instead of just noted as missing.
  refundCount: number | null;
  refundDollars: number | null;
  chargebackCount: number | null;
  chargebackDollars: number | null;
  // Webinar funnel, added to the form 2026-10-12. The form's "Leads" are
  // webinar opt-ins, a different count from the Leads-table opt-ins above.
  webinarOptInsPaid: number | null;
  webinarOptInsOrganic: number | null;
  webinarOptInRate: number | null;
  vipPurchasesPaid: number | null;
  vipPurchasesOrganic: number | null;
  vipCashPaid: number | null;
  vipCashOrganic: number | null;
  hookRate: number | null;
  holdRate: number | null;
  adFrequency: number | null;
  cpm: number | null;
  costPerLinkClick: number | null;
  linkClickThroughRate: number | null;
  // Live webinar fields, added to Aaron's form 2026-10-16.
  webinarShowRate: number | null;
  liveAttendees: number | null;
  liveAttendeesAtPitch: number | null;
  retentionRateUntilPitch: number | null;
  webinarBookingRate: number | null;
  // High ticket VSL (VTurb), from "High Ticket VSL Daily Stats" only.
  htVslViews: number | null;
  htVslPlays: number | null;
  htVslPlayRate: number | null;
  htVslEngagementRate: number | null;
  // Bronson AI ($97/mo subscription), added to Bronson's form 2026-10-15,
  // split Paid / Organic like VIP. Totals are Paid + Organic. Cash is the
  // bigger of the form and Whop for the day, never both.
  bronsonAiSales: number | null;
  bronsonAiSalesPaid: number | null;
  bronsonAiSalesOrganic: number | null;
  bronsonAiCash: number | null;
  bronsonAiCashPaid: number | null;
  bronsonAiCashOrganic: number | null;
  bronsonAiChurned: number | null;
  /** Templates and SOPs sold on Whop. Bronson only, straight from Whop (no form field). */
  addOnCashPaid: number | null;
  /** Bronson's low ticket (the $20 front end and its bumps), already inside addOnCashPaid. */
  frontEndCash?: number | null;
  addOnCashOrganic: number | null;
};

export type EodDialerRow = {
  id: string;
  name: string | null;
  setterName: string | null;
  date: string | null;
  outboundDials: number | null;
  pickups: number | null;
  callsBookedSet: number | null;
  callsShowed: number | null;
  convosOver2Min: number | null;
  totalTalkTimeRaw: string | null;
};

export type SpeedToLeadRow = {
  id: string;
  name: string | null;
  createdAt: string | null;
  firstCallAt: string | null;
  minutesToCall: number | null;
  status: string | null;
  /** Last 10 digits; used to dedupe the same person across GHL contacts. */
  phone: string | null;
  /** Human outbound calls / touch points (double-dial = 1) in the first 14 days. */
  calls: number | null;
  touchPoints: number | null;
};

export type LeaderboardRow = {
  id: string;
  email: string | null;
  name: string | null;
  entries: number | null;
  lastUpdated: string | null;
};

/** a + b, where a blank side counts as 0 but both blank stays null (no data). */
/**
 * One Marketing Daily Metrics record per date. The team submits the
 * post-webinar card as its own row with only the live webinar fields
 * (Show Rate, Live Attendees, ...), on the same date as that day's daily row.
 * Every per-day map downstream keeps one row per date, so the rows are merged
 * here: a later row only fills fields the earlier row left blank.
 */
function mergeSameDateRecords<R extends { id: string; fields: Record<string, unknown> }>(records: R[]): R[] {
  const byDate = new Map<string, R>();
  const out: R[] = [];
  for (const r of records) {
    const date = parseDateOnly(r.fields.Date);
    const first = date ? byDate.get(date) : undefined;
    if (!date || !first) {
      const copy = { ...r, fields: { ...r.fields } };
      if (date) byDate.set(date, copy);
      out.push(copy);
      continue;
    }
    for (const [k, v] of Object.entries(r.fields)) {
      if (v !== null && v !== undefined && v !== "" && (first.fields[k] === undefined || first.fields[k] === null || first.fields[k] === "")) {
        first.fields[k] = v;
      }
    }
  }
  return out;
}

function addNullable(a: number | null, b: number | null): number | null {
  return a === null && b === null ? null : (a ?? 0) + (b ?? 0);
}

/**
 * A lead's Eastern-time opt-in day. Aaron stores "Created At" as a UTC
 * timestamp; Bronson stores a plain date that is the UTC day (so an 8pm+ ET
 * opt-in reads as tomorrow); Ecom Simulation's plain date is already Eastern.
 * When the plain date is exactly the UTC day Airtable created the record,
 * it was stamped at opt-in time, so use that creation time's Eastern day.
 */
function leadEasternDate(createdAt: string | undefined, recordCreatedTime: string) {
  if (createdAt && createdAt.length <= 10 && recordCreatedTime) {
    if (createdAt === recordCreatedTime.slice(0, 10)) return toEasternDateOnly(recordCreatedTime);
  }
  return toEasternDateOnly(createdAt);
}

type RefundDay = Pick<
  MarketingDailyMetricRow,
  "refundCount" | "refundDollars" | "chargebackCount" | "chargebackDollars"
>;

type VslDay = {
  views: number | null;
  plays: number | null;
  playRate: number | null;
  engagementRate: number | null;
};

export type MarketingFormOptions = {
  /**
   * Aaron / Ecom Simulation forms have no "(Organic)" columns: a plain column
   * (no "Paid" in its name) IS the organic figure and the "(Paid)" column is
   * logged on top, so Total = Paid + Organic. Applies to low-ticket sales and
   * cash, and to high-ticket cash when the base has no explicit (Organic)
   * column. Bronson has explicit Paid/Organic columns and keeps treating its
   * plain column as the combined total.
   */
  plainColumnsAreOrganic?: boolean;
  /** Aaron: no webinar, so the form's "Leads (Paid/Organic)" are daily opt-in counts. */
  leadsColumnsAreOptIns?: boolean;
  /**
   * Bronson: the same, but only from this day on. Before it those columns and
   * "Opt In Rate (Webinar)" are webinar registrations.
   */
  leadsColumnsAreOptInsFrom?: string;
  /** Aaron: low ticket cash per day, all paid traffic. */
  frontEndCash?: () => Promise<Map<string, number>>;
  /** Aaron: Scorecard columns read live from their source, laid over what the sheet has. */
  liveColumns?: () => Promise<Map<string, Record<string, number>>>;
  /** Bronson: templates and Bronson AI sold on Whop count as cash on their day. */
  includeWhopCash?: boolean;
};

export function createAirtableTables(
  baseId: string,
  tableIds: TableIds,
  formOptions: MarketingFormOptions = {}
) {
  async function getLeads(): Promise<LeadRow[]> {
    const records = await airtableListAllIncremental<{
      Name?: string;
      Email?: string;
      Phone?: string;
      Source?: string;
      "Created At"?: string;
      "Cash Collected"?: string;
    }>(baseId, tableIds.leads);

    return records.map((r) => ({
      id: r.id,
      name: r.fields.Name ?? null,
      email: r.fields.Email ?? null,
      phone: r.fields.Phone ?? null,
      source: r.fields.Source ?? null,
      createdAt: leadEasternDate(r.fields["Created At"], r.createdTime),
      cashCollected: parseNumericText(r.fields["Cash Collected"]),
    }));
  }

  async function getVslDailyStats(tableId: string | undefined) {
    const byDate = new Map<string, VslDay>();
    if (!tableId) return byDate;
    const records = await airtableListAll<Record<string, unknown>>(baseId, tableId);
    for (const r of records) {
      const date = parseDateOnly(r.fields.Date);
      if (!date) continue;
      byDate.set(date, {
        views: parseNumericText(r.fields["VSL Views"]),
        plays: parseNumericText(r.fields["VSL Plays"]),
        playRate: parseNumericText(r.fields["VSL Play Rate"]),
        engagementRate: parseNumericText(r.fields["VSL Engagement Rate"]),
      });
    }
    return byDate;
  }

  async function getRefundsByDate() {
    const byDate = new Map<string, RefundDay>();
    if (!tableIds.refunds) return byDate;
    const records = await airtableListAll<Record<string, unknown>>(baseId, tableIds.refunds);
    for (const r of records) {
      const date = parseDateOnly(r.fields.Date);
      if (!date) continue;
      // More than one row on the same day adds up.
      const day = byDate.get(date);
      byDate.set(date, {
        refundCount: addNullable(day?.refundCount ?? null, parseNumericText(r.fields["Refund count"])),
        refundDollars: addNullable(day?.refundDollars ?? null, parseNumericText(r.fields["Refund dollars"])),
        chargebackCount: addNullable(day?.chargebackCount ?? null, parseNumericText(r.fields["Chargebacks"] ?? r.fields["Disputes"])),
        chargebackDollars: addNullable(
          day?.chargebackDollars ?? null,
          parseNumericText(r.fields["Chargebacks dollars"] ?? r.fields["Dispute dollars"])
        ),
      });
    }
    return byDate;
  }

  async function getWhopCash(): Promise<Map<string, WhopCashDay>> {
    if (!formOptions.includeWhopCash) return new Map();
    const [payments, leads, cortana, notes] = await Promise.all([getWhopPayments(), getLeads(), cortanaOrNone(), getPostCallNotes()]);
    return whopCashByDay(payments, buildLeadSourceLookup(leads), frontEndCashByDay(cortana, notes));
  }

  /** Bronson's affiliate columns come from the Affiliate PCN since Dec 31, live, so today counts before the 4 AM fill. */
  async function getAffiliateDays(): Promise<Map<string, Record<string, number>>> {
    if (!formOptions.includeWhopCash) return new Map();
    const { deals, paid } = await getBronsonAffiliateDeals();
    const dates = new Set(deals.map((d) => d.date).filter((d): d is string => !!d && d >= FRONT_END_FROM));
    return new Map([...dates].map((d) => [d, affiliateDay(deals, d, paid).live]));
  }

  /** Bronson's high ticket columns come from the Post Call Notes and Follow Up Payments since Dec 31, live. */
  const getHighTicketDays = async () => (formOptions.includeWhopCash ? getBronsonHighTicketDays() : new Map<string, Record<string, number>>());

  /**
   * Marketing Daily Metrics rows, with VSL Views / Play Rate / Engagement Rate
   * filled from VTurb's "VSL Daily Stats" on days the form has no VSL numbers
   * (the form is the source of truth when it has them). A VTurb day
   * with no form row yet (today, or before the team submits) gets its own row
   * with only the VSL fields filled, so those cards never sit empty.
   *
   * Refunds / chargebacks come from the offer's "Refunds" table. The form's
   * old refund columns only count on days that table has no row for.
   */
  async function getMarketingDailyMetrics(): Promise<MarketingDailyMetricRow[]> {
    const [rawFormRecords, vslByDate, htVslByDate, refundsByDate, whopByDate, affiliateByDate, highTicketByDate, cortanaByDate, frontEndByDate, liveByDate] = await Promise.all([
      airtableListAll<Record<string, unknown>>(baseId, tableIds.marketingDailyMetrics),
      getVslDailyStats(tableIds.vslDailyStats),
      getVslDailyStats(tableIds.htVslDailyStats),
      getRefundsByDate(),
      getWhopCash(),
      getAffiliateDays(),
      getHighTicketDays(),
      // Ad spend live from Cortana, so today has it before the 4 AM fill.
      formOptions.includeWhopCash ? getCortanaDays() : new Map<string, { spend: number }>(),
      formOptions.frontEndCash?.() ?? new Map<string, number>(),
      formOptions.liveColumns?.() ?? new Map<string, Record<string, number>>(),
    ]);
    const formRecords = mergeSameDateRecords(rawFormRecords);
    const formDates = new Set(formRecords.map((r) => parseDateOnly(r.fields.Date)));
    const extraDates = new Set(
      [...vslByDate.keys(), ...htVslByDate.keys(), ...refundsByDate.keys(), ...whopByDate.keys(), ...affiliateByDate.keys(), ...highTicketByDate.keys(), ...cortanaByDate.keys(), ...frontEndByDate.keys(), ...liveByDate.keys()].filter(
        (date) => !formDates.has(date)
      )
    );
    const records = [
      ...formRecords,
      ...[...extraDates].map((date) => ({
        id: `extra-${date}`,
        fields: { Date: date } as Record<string, unknown>,
      })),
    ].map((r) => {
      const date = parseDateOnly(r.fields.Date) ?? "";
      const small = formOptions.includeWhopCash && typedTooSmall(r.fields, date, FRONT_END_FROM);
      return { ...r, fields: { ...r.fields, ...affiliateByDate.get(date), ...(small ? NO_HIGH_TICKET : {}), ...highTicketByDate.get(date), ...liveByDate.get(date) } };
    });

    // The high ticket VSL has no form column: its numbers go on the first row
    // of each day, so a duplicated form row can't double-count them.
    const htOverlaid = new Set<string>();
    const withHtVsl = records.map(parseMarketingRecord).map((row) => {
      const ht = row.date ? htVslByDate.get(row.date) : undefined;
      if (!ht || !row.date || htOverlaid.has(row.date)) return row;
      htOverlaid.add(row.date);
      return {
        ...row,
        htVslViews: ht.views,
        htVslPlays: ht.plays,
        htVslPlayRate: ht.playRate,
        htVslEngagementRate: ht.engagementRate,
      };
    });

    const overlaid = new Set<string>();
    const rows = withHtVsl.map((row) => {
      const vsl = row.date ? vslByDate.get(row.date) : undefined;
      if (!vsl || !row.date) return row;
      // The form wins whenever the team logged VSL numbers for that day;
      // VTurb only fills days the form left blank (or at 0 views).
      if ((row.vslViews ?? 0) > 0) return row;
      // Only one row per day carries the VTurb numbers, so a duplicated form
      // row can't double-count views.
      if (overlaid.has(row.date)) {
        return { ...row, vslViews: null, vslPlays: null, vslPlayRate: null, vslEngagementRate: null };
      }
      overlaid.add(row.date);
      return {
        ...row,
        vslViews: vsl.views,
        vslPlays: vsl.plays,
        vslPlayRate: vsl.playRate,
        vslEngagementRate: vsl.engagementRate,
      };
    });

    // The day's last row carries the Refunds table numbers and any other row
    // for that day is blanked, so a duplicated form row can't double-count.
    const lastRowOfDate = new Map<string, number>();
    rows.forEach((row, i) => {
      if (row.date) lastRowOfDate.set(row.date, i);
    });
    const withRefunds = rows.map((row, i) => {
      const refunds = row.date ? refundsByDate.get(row.date) : undefined;
      if (!refunds || !row.date) return row;
      if (lastRowOfDate.get(row.date) !== i) {
        return { ...row, refundCount: null, refundDollars: null, chargebackCount: null, chargebackDollars: null };
      }
      return { ...row, ...refunds };
    });
    // Same-date form rows are already merged, so each day has one row to put its Whop cash on.
    return withRefunds.map((row) => {
      const whop = row.date ? whopByDate.get(row.date) : undefined;
      const spend = row.date ? cortanaByDate.get(row.date)?.spend : undefined;
      const frontEnd = row.date ? frontEndByDate.get(row.date) : undefined;
      return {
        ...row,
        ...(whop ? whopCashFields(whop, row) : {}),
        ...(spend ? { adSpendMeta: spend } : {}),
        // Low ticket sits inside the add-on cash, as it does for Bronson, so every total picks it up.
        ...(frontEnd ? { frontEndCash: frontEnd, addOnCashPaid: frontEnd } : {}),
      };
    });
  }

  function parseMarketingRecord(r: {
    id: string;
    fields: Record<string, unknown>;
  }): MarketingDailyMetricRow {
    const f = r.fields;
    const salesLTRaw = parseNumericText(
      f["Sales - Low Ticket (Sales team)"] ?? f["Sales - Low Ticket"]
    );
    // Each offer's base worded/cased this column differently: Bronson
    // "Affiliate – Sales (Paid)" ("Low ticket sales (paid)" until 2027-01-01,
    // when low ticket came to mean the $20 front end), Aaron "Sales - Low Ticket (Paid)", Ecom
    // Simulation "Low Ticket Sales (Paid)" — check all three so this
    // generic parser covers every offer's actual column.
    const salesLTPaid = parseNumericText(
      f["Affiliate – Sales (Paid)"] ??
        f["Low ticket sales (paid)"] ??
        f["Sales - Low Ticket (Paid)"] ??
        f["Low Ticket Sales (Paid)"]
    );
    const plainIsOrganic = formOptions.plainColumnsAreOrganic === true;
    const salesLTOrganicExplicit = plainIsOrganic
      ? salesLTRaw
      : parseNumericText(f["Affiliate – Sales (Organic)"] ?? f["Low ticket sales (Organic)"] ?? f["Low ticket sales (organic)"]);
    const cashLTPlain = parseNumericText(f["Cash Collected - Low ticket"]);
    const cashLTRaw = plainIsOrganic ? null : cashLTPlain;
    // Same story: Bronson "Affiliate – Cash Collected (Paid)", Aaron "Cash
    // collected - Low ticket (Paid)", Ecom Simulation "Cash Low ticket
    // (Paid)".
    const cashLTPaid = parseNumericText(
      f["Affiliate – Cash Collected (Paid)"] ??
        f["Low ticket cash collected (Paid)"] ??
        f["Cash collected - Low ticket (Paid)"] ??
        f["Cash Low ticket (Paid)"]
    );
    const cashLTOrganicExplicit = plainIsOrganic
      ? cashLTPlain
      : parseNumericText(f["Affiliate – Cash Collected (Organic)"] ?? f["Low ticket cash collected (Organic)"]);
    // Bronson "Cash collected (High Ticket)", Aaron "High Ticket Cash
    // Collected", Ecom Simulation "High ticket cash collected".
    const cashHTRaw = parseNumericText(
      f["Cash collected (High Ticket)"] ??
        f["High Ticket Cash Collected"] ??
        f["High ticket cash collected"]
    );
    // Aaron's field is spelled/named differently ("high Ticket Cash
    // (Paid)") than Bronson/Ecom Simulation's ("High ticket cash
    // collected (Paid)") — check both so this generic parser covers
    // every offer's actual column.
    const cashHTPaid = parseNumericText(
      f["High ticket cash collected (Paid)"] ?? f["high Ticket Cash (Paid)"]
    );
    const cashHTOrganicTyped = parseNumericText(f["High ticket cash collected (Organic)"]);
    const cashHTOrganicExplicit = plainIsOrganic
      ? cashHTOrganicTyped ?? cashHTRaw
      : cashHTOrganicTyped;
    // Bronson stopped filling in the combined Total column starting
    // 2026-09 and only types the Paid/Organic split; Aaron/Ecom Simulation
    // type the Total and only occasionally split out Paid. So neither
    // side is authoritative on its own — cash must never fall out of the
    // Paid + Organic rows just because one column was left blank:
    //   Paid    = as typed (blank = $0 paid)
    //   Organic = the bigger of the typed Organic and (Total − Paid)
    //   Total   = Paid + Organic, so it can never sit below its own parts
    // Matches the Agency rollup (lib/agency.ts). A day with no cash figure
    // in any of the three columns stays null (no data), not $0.
    const splitCash = (
      total: number | null,
      paid: number | null,
      organicExplicit: number | null
    ) => {
      if (total === null && paid === null && organicExplicit === null) {
        return { total: null, paid: null, organic: null };
      }
      const p = paid ?? 0;
      const organic = Math.max(organicExplicit ?? 0, (total ?? 0) - p, 0);
      return { total: p + organic, paid: p, organic };
    };
    const cashLTSplit = splitCash(cashLTRaw, cashLTPaid, cashLTOrganicExplicit);
    const cashHTSplit = splitCash(plainIsOrganic ? null : cashHTRaw, cashHTPaid, cashHTOrganicExplicit);
    const cashLT = cashLTSplit.total;
    const cashHT = cashHTSplit.total;
    // Sales counts keep the older rule: Total is a floor, rebuilt from
    // Paid/Organic when blank; Organic is only inferred once Paid is typed.
    const minusPaid = (total: number | null, paid: number | null) =>
      total === null || paid === null ? null : Math.max(0, total - paid);
    const reconcileTotal = (
      raw: number | null,
      paid: number | null,
      organicExplicit: number | null
    ) => raw ?? (paid !== null || organicExplicit !== null ? (paid ?? 0) + (organicExplicit ?? 0) : null);
    const salesLT = reconcileTotal(
      plainIsOrganic ? null : salesLTRaw,
      salesLTPaid,
      salesLTOrganicExplicit
    );
    // Unlike the form's other percent fields (native Airtable percent
    // type, always a 0–1 fraction), "Conversion Rate (Paid)/(Organic)" is
    // free text and the team types whole percents into it ("25" meaning
    // 25%, not 2500%). A genuine fraction is never > 1, so this is a safe
    // one-way normalization regardless of which convention a given row
    // used.
    const asFraction = (v: number | null) => (v !== null && v > 1 ? v / 100 : v);
    const htClosedOrganic = parseNumericText(
      f["High Ticket Deals Closed"] ?? f["High ticket closes"]
    );
    const htClosedPaid = parseNumericText(
      f["High Ticket Deals Closed (Paid)"] ??
        f["High Ticket Closed (Paid)"] ??
        f["High ticket closes (Paid)"]
    );
    const date = parseDateOnly(f.Date);
    const from = formOptions.leadsColumnsAreOptInsFrom;
    const switchedToOptIns = !!from && !!date && date >= from;
    const leadsAreOptIns = formOptions.leadsColumnsAreOptIns || switchedToOptIns;
    return {
      id: r.id,
      date,
      dials: parseNumericText(f.Dials),
      optInsPaid: parseNumericText(
        f["Opt ins (Paid)"] ?? (leadsAreOptIns ? f["Leads (Paid)"] : undefined)
      ),
      optInsOrganic: parseNumericText(
        f["Opt ins (Organic)"] ?? (leadsAreOptIns ? f["Leads (Organic)"] : undefined)
      ),
      salesLowTicket: salesLT,
      cashCollectedLowTicket: cashLT,
      salesLowTicketPaid: salesLTPaid,
      salesLowTicketOrganic: salesLTOrganicExplicit ?? minusPaid(salesLT, salesLTPaid),
      cashCollectedLowTicketPaid: cashLTSplit.paid,
      cashCollectedLowTicketOrganic: cashLTSplit.organic,
      cashCollectedHighTicketPaid: cashHTSplit.paid,
      cashCollectedHighTicketOrganic: cashHTSplit.organic,
      funnelConversionRatePaid: asFraction(parseNumericText(f["Conversion Rate (Paid)"])),
      funnelConversionRateOrganic: asFraction(
        parseNumericText(f["Conversion Rate (Organic)"]) ??
          parseNumericText(f["Funnel Conversion rate Organic"]) ??
          // No "Paid" in the name, so it's the organic rate (client rule).
          parseNumericText(f["Funnel Conversion rate (Lt Sales/opt ins)"])
      ),
      adSpendMeta: parseNumericText(f["Ad Spend Meta"]),
      changesMadeToday: (f["Changes Made Today"] as string) ?? null,
      costPerLeadMeta: parseNumericText(f["Cost per Lead (Meta)"]),
      landingPageConnectRate: parseNumericText(f["Landing Page Connect Rate"]),
      optInRate: parseNumericText(
        f["Opt in rate (opt ins vs views)"] ??
          f["Opt In Rate (Base44)"] ??
          (switchedToOptIns ? f["Opt In Rate (Webinar)"] : undefined)
      ),
      base44Signups: parseNumericText(f["Base44 – Signups"]),
      base44Cash: parseNumericText(f["Base44 – Total Cash"]),
      peopleSoldPaid: parseNumericText(f["Affiliate – People Sold (Paid)"] ?? f["People sold (Paid)"]),
      peopleSoldOrganic: parseNumericText(f["Affiliate – People Sold (Organic)"] ?? f["People sold (Organic)"]),
      vslViews: parseNumericText(f["VSL Views"]),
      vslPlayRate: parseNumericText(f["VSL Play Rate"]),
      vslEngagementRate: parseNumericText(f["VSL Engagement Rate"]),
      vslPlays: null,
      confirmationEmailOpenRate: parseNumericText(f["Confirmation Email open rate"]),
      // Only the pickups-vs-opt-ins version is the dashboard's Connection
      // Rate; Bronson's "(On total dials)" is a different metric.
      connectionRate: parseNumericText(f["Connection rate (Pick ups vs opt ins)"]),
      closeRateLowTicket: parseNumericText(f["Close rate - Low ticket"]),
      funnelConversionRate: parseNumericText(f["Funnel Conversion rate (Lt Sales/opt ins)"]),
      cashCollectedHighTicket: cashHT,
      // Bronson "Revenue (High Ticket)", Aaron "High TIcket Revenue" (sic —
      // that's the actual Airtable field name, typo and all), Ecom
      // Simulation "High ticket revenue".
      // Plain revenue column is organic; Aaron also logs "High Ticket Revenue
      // (Paid)" on top of it, so the total is the two added together.
      revenueHighTicket: addNullable(
        parseNumericText(
          f["Revenue (High Ticket)"] ?? f["High TIcket Revenue"] ?? f["High ticket revenue"]
        ),
        parseNumericText(f["High Ticket Revenue (Paid)"] ?? f["High ticket revenue (Paid)"])
      ),
      // Bronson / Aaron / Ecom Simulation each named these differently.
      callsBooked: parseNumericText(
        f["Calls booked (On calendar)"] ??
          f["High Ticket Calls On The Calendar"] ??
          f["Calls on the calendar"]
      ),
      callsShowed: parseNumericText(
        f["Calls Showed"] ?? f["High Ticket Calls Shown"] ?? f["Calls shown"]
      ),
      // No form has an "(Organic)" closes column: the plain column is the
      // organic closes and "(Paid)" is logged on top, so total = both added.
      // Bronson calls the paid one "High Ticket Deals Closed (Paid)", Aaron
      // "High Ticket Closed (Paid)", Ecom Simulation "High ticket closes (Paid)".
      highTicketDealsClosed: addNullable(htClosedOrganic, htClosedPaid),
      highTicketDealsClosedPaid: htClosedPaid,
      highTicketDealsClosedOrganic: htClosedOrganic,
      refundCount: parseNumericText(f["Refund count"]),
      refundDollars: parseNumericText(f["Refund dollars"]),
      chargebackCount: parseNumericText(f["Chargebacks"]),
      chargebackDollars: parseNumericText(f["Chargebacks dollars"]),
      webinarOptInsPaid: switchedToOptIns ? null : parseNumericText(f["Leads (Paid)"]),
      webinarOptInsOrganic: switchedToOptIns ? null : parseNumericText(f["Leads (Organic)"]),
      // Bronson "Opt In Rate (Webinar)", Aaron "Opt In Rate".
      webinarOptInRate: switchedToOptIns
        ? null
        : parseNumericText(f["Opt In Rate (Webinar)"] ?? f["Opt In Rate"]),
      vipPurchasesPaid: parseNumericText(f["VIP Purchase (Paid)"]),
      vipPurchasesOrganic: parseNumericText(f["VIP Purchase (Organic)"]),
      vipCashPaid: parseNumericText(f["VIP Purchase Cash (Paid)"]),
      vipCashOrganic: parseNumericText(f["VIP Purchase Cash (Organic)"]),
      hookRate: parseNumericText(f["Hook rate"]),
      holdRate: parseNumericText(f["Hold Rate"]),
      adFrequency: parseNumericText(f["Frequency"]),
      cpm: parseNumericText(f["CPM's"]),
      costPerLinkClick: parseNumericText(f["Cost per link click"]),
      linkClickThroughRate: parseNumericText(f["LCTR"]),
      webinarShowRate: parseNumericText(f["Show Rate"]),
      liveAttendees: parseNumericText(f["Live Attendees"]),
      liveAttendeesAtPitch: parseNumericText(f["Live Attendees at Pitch"]),
      retentionRateUntilPitch: parseNumericText(f["Retention Rate Until Pitch"]),
      webinarBookingRate: parseNumericText(f["Booking rate"]),
      htVslViews: null,
      htVslPlays: null,
      htVslPlayRate: null,
      htVslEngagementRate: null,
      bronsonAiSales: addNullable(
        parseNumericText(f["Bronson AI Sales (Paid)"]),
        parseNumericText(f["Bronson AI Sales (Organic)"])
      ),
      bronsonAiSalesPaid: parseNumericText(f["Bronson AI Sales (Paid)"]),
      bronsonAiSalesOrganic: parseNumericText(f["Bronson AI Sales (Organic)"]),
      bronsonAiCash: addNullable(
        parseNumericText(f["Bronson AI Cash Collected (Paid)"]),
        parseNumericText(f["Bronson AI Cash Collected (Organic)"])
      ),
      bronsonAiCashPaid: parseNumericText(f["Bronson AI Cash Collected (Paid)"]),
      bronsonAiCashOrganic: parseNumericText(f["Bronson AI Cash Collected (Organic)"]),
      bronsonAiChurned: parseNumericText(f["Bronson AI Churned"]),
      addOnCashPaid: null,
      addOnCashOrganic: null,
    };
  }

  async function getEodDialer(): Promise<EodDialerRow[]> {
    const records = await airtableListAll<Record<string, unknown>>(baseId, tableIds.eodDialer);

    return records.map((r) => {
      const f = r.fields;
      return {
        id: r.id,
        name: (f.Name as string) ?? null,
        setterName: (f["Setter Name"] as string) ?? null,
        date: parseDateOnly(f.Date),
        outboundDials: parseNumericText(f["# of Outbound Dials"]),
        pickups: parseNumericText(f["How many people picked up"]),
        callsBookedSet: parseNumericText(f["# Calls Booked/Set"]),
        callsShowed: parseNumericText(f["# Calls Showed"]),
        convosOver2Min: parseNumericText(f["How many convos did you have today (Over 2 mins)"]),
        totalTalkTimeRaw: (f["Total Talk Time"] as string) ?? null,
      };
    });
  }

  async function getSpeedToLead(): Promise<SpeedToLeadRow[]> {
    const records = await airtableListAllIncremental<{
      Name?: string;
      "Lead Time"?: string;
      "Created At"?: string;
      Phone?: string;
      Calls?: number;
      "Touch Points"?: number;
      "First Call At"?: string;
      "Minutes to Call"?: number;
      Status?: string;
    }>(baseId, tableIds.speedToLead);

    return records.map((r) => ({
      id: r.id,
      name: r.fields.Name ?? null,
      // "Lead Time" on Speed to Lead v2; older tables call it "Created At".
      createdAt: r.fields["Lead Time"] ?? r.fields["Created At"] ?? null,
      firstCallAt: r.fields["First Call At"] ?? null,
      minutesToCall:
        typeof r.fields["Minutes to Call"] === "number" ? r.fields["Minutes to Call"] : null,
      status: r.fields.Status ?? null,
      phone: r.fields.Phone ?? null,
      calls: typeof r.fields.Calls === "number" ? r.fields.Calls : null,
      touchPoints: typeof r.fields["Touch Points"] === "number" ? r.fields["Touch Points"] : null,
    }));
  }

  async function getLeaderboard(): Promise<LeaderboardRow[]> {
    const records = await airtableListAll<{
      Email?: string;
      Name?: string;
      Entries?: number;
      "Last Updated"?: string;
    }>(baseId, tableIds.leaderboard);

    return records.map((r) => ({
      id: r.id,
      email: r.fields.Email ?? null,
      name: r.fields.Name ?? null,
      entries: typeof r.fields.Entries === "number" ? r.fields.Entries : null,
      lastUpdated: r.fields["Last Updated"] ?? null,
    }));
  }

  return { getLeads, getMarketingDailyMetrics, getEodDialer, getSpeedToLead, getLeaderboard };
}

export const {
  getLeads,
  getMarketingDailyMetrics,
  getEodDialer,
  getSpeedToLead,
  getLeaderboard,
} = createAirtableTables(BRONSON_BASE_ID, BRONSON_TABLE_IDS, {
  includeWhopCash: true,
  leadsColumnsAreOptInsFrom: BRONSON_BASE44_FROM,
});

// Per-call closer log — richer than EOD Closer's daily aggregate (tracks the
// actual tier pitched and where the lead came from, per call), so this is
// the source of truth for pitch/close/lead-source breakdowns.
const POST_CALL_NOTE_TABLE_ID = "tbltiRXQvojxiTJaM";

// Matched by the offer's name inside the answer, not the full text: the price
// in brackets gets reworded and tiers get added per base ("Mid tier ($3k)",
// "OG Flagship ($5k)", "Flagship ($6.8k)").
const HIGH_TICKET_TIER = /mid tier|flagship/i;
const FOLLOW_UP_PAYMENT_TABLE_ID = "tblIv06rB4qG0msnZ";
const CLOSED_OUTCOMES = ["Closed (PIF)", "Payment Plan"];

export type PostCallNoteRow = {
  id: string;
  date: string | null;
  repName: string | null;
  leadName: string | null;
  leadEmail: string | null;
  source: string | null;
  callOutcome: string | null;
  offerPitched: string | null;
  cashCollected: number | null;
  totalRevenue: number | null;
  fathomLink: string | null;
};

export async function getPostCallNotes(): Promise<PostCallNoteRow[]> {
  const records = await airtableListAll<Record<string, unknown>>(
    BRONSON_BASE_ID,
    POST_CALL_NOTE_TABLE_ID
  );

  return records.map((r) => {
    const f = r.fields;
    return {
      id: r.id,
      date: parseDateOnly(f.Date),
      repName: (f["Setters Full Name"] as string) ?? (f["Setters Name"] as string) ?? null,
      leadName: (f["Full Name (Lead)"] as string) ?? null,
      leadEmail: (f["Email (Lead)"] as string) ?? null,
      source: (f["Source of Lead (Where they came from)"] as string) ?? null,
      callOutcome: (f["Call Outcome"] as string) ?? null,
      offerPitched: (f["Offer Pitched On/Closed"] as string) ?? null,
      cashCollected: parseNumericText(f["Cash Collected"]),
      totalRevenue: parseNumericText(f["Total Revenue"]),
      fathomLink: typeof f["Fathom Link"] === "string" ? f["Fathom Link"].trim() || null : null,
    };
  });
}

// One row per lead per Eastern-time day with a 1+ minute phone conversation,
// written hourly by the n8n "Bronson · Connected Calls Collector (GHL →
// Airtable)" workflow. Source comes from the lead's GHL tag ("Base44 Paid" /
// "Base44 Organic"), which the two opt-in workflows apply on entry — so only
// leads who opted in after 2026-09-19 can appear here.
const CONNECTED_CALLS_TABLE_ID = "tblvKz06oPjczAk0p";

export type ConnectedCallRow = {
  id: string;
  date: string | null;
  contactId: string | null;
  source: string | null;
  callsOverOneMin: number | null;
};

/** The columns the dashboard reads from a Connected Calls table. */
export const CONNECTED_CALL_FIELDS = ["Date", "Contact ID", "Source", "Calls Over 1 Min"];

export async function getConnectedCalls(): Promise<ConnectedCallRow[]> {
  // Big and upsert-only (never deleted): the partitioned read, like Leads.
  const records = await airtableListAllIncremental<Record<string, unknown>>(
    BRONSON_BASE_ID,
    CONNECTED_CALLS_TABLE_ID,
    CONNECTED_CALL_FIELDS
  );

  return records.map((r) => ({
    id: r.id,
    date: parseDateOnly(r.fields.Date),
    contactId: (r.fields["Contact ID"] as string) ?? null,
    source: (r.fields.Source as string) ?? null,
    callsOverOneMin:
      typeof r.fields["Calls Over 1 Min"] === "number" ? r.fields["Calls Over 1 Min"] : null,
  }));
}

// One row per Calendly "Inner Table Gameplan" booking, written by the n8n
// booking workflow (27mSFVcr9fHHm5uC) since 2026-10-19 and backfilled from
// 2026-10-08. Source is the lead's "masterclass paid" / "masterclass organic"
// GHL tag at booking time; "Unknown" when they never registered for the
// masterclass. The cancel workflow ticks Canceled (and Rescheduled when the
// cancel was a reschedule, whose new time is its own row).
const BOOKINGS_TABLE_ID = "tblLZwboT5tfhq3H5";

export type BookingRow = {
  id: string;
  bookedDate: string | null;
  callTime: string | null;
  source: string | null;
  contactId: string | null;
  canceled: boolean;
  rescheduled: boolean;
  /** "Invitee" = the lead canceled themselves; "Host" = our side canceled. */
  canceledBy: string | null;
  /** "Masterclass" (Inner Table Gameplan Masterclass) or "VSL" (Inner Table Gameplan). */
  funnel: string | null;
  /** Lowercased; ties the booking to the lead's Post Call Note. */
  email?: string | null;
  name?: string | null;
};

export async function getBookings(): Promise<BookingRow[]> {
  const records = await airtableListAll<Record<string, unknown>>(BRONSON_BASE_ID, BOOKINGS_TABLE_ID);
  return records.map((r) => ({
    id: r.id,
    bookedDate: parseDateOnly(r.fields["Booked Date"]),
    callTime: typeof r.fields["Call Time"] === "string" ? (r.fields["Call Time"] as string) : null,
    source: (r.fields.Source as string) ?? null,
    contactId: (r.fields["Contact ID"] as string) || null,
    canceled: r.fields.Canceled === true,
    rescheduled: r.fields.Rescheduled === true,
    canceledBy: (r.fields["Canceled By"] as string) ?? null,
    funnel: (r.fields.Funnel as string) ?? null,
    email: typeof r.fields.Email === "string" ? r.fields.Email.trim().toLowerCase() : null,
    name: (r.fields.Name as string) || null,
  }));
}

// One row per WebinarJam registrant per session, written by the WebinarJam
// workflow (bVSWLTEH1cHOsNDH) since 2026-10-19 and backfilled from the
// WebinarJam API. Stage only moves forward; attendees are dated by the day
// they watched live. Source follows the masterclass paid / organic tag.
const MASTERCLASS_REGISTRANTS_TABLE_ID = "tblekAN7Ba1YCeEa9";

export type MasterclassRegistrantRow = {
  id: string;
  sessionDate: string | null;
  /** Day they registered (WebinarJam reads only). */
  signupDate?: string | null;
  /** Lowercased email (WebinarJam reads only), to match their booked call. */
  email?: string | null;
  source: string | null;
  stage: string | null;
  /** Live room, seconds into the session (WebinarJam reads only; null if they never came in). */
  enteredAt?: number | null;
  leftAt?: number | null;
};

export async function getMasterclassRegistrants(): Promise<MasterclassRegistrantRow[]> {
  const records = await airtableListAll<Record<string, unknown>>(BRONSON_BASE_ID, MASTERCLASS_REGISTRANTS_TABLE_ID);
  return records.map((r) => ({
    id: r.id,
    sessionDate: parseDateOnly(r.fields["Session Date"]),
    source: (r.fields.Source as string) ?? null,
    stage: (r.fields.Stage as string) ?? null,
  }));
}

export function wasPitched(row: PostCallNoteRow): boolean {
  return !!row.offerPitched && row.offerPitched !== "No Pitch/No Show";
}

export function wasHighTicketPitched(row: PostCallNoteRow): boolean {
  return !!row.offerPitched && HIGH_TICKET_TIER.test(row.offerPitched);
}

export function wasClosed(row: PostCallNoteRow): boolean {
  return !!row.callOutcome && CLOSED_OUTCOMES.includes(row.callOutcome);
}

// EOD Dialer/EOD Closer/Post Call Note above are Bronson's legacy tracking —
// the team stopped submitting them mid-July 2026. Current activity (through
// today) lives in these two tables instead, same pattern as Ecom Simulation's
// Affiliate EOD/PCN, but with Bronson's own field names and — unlike Ecom
// Simulation — real high-ticket data, since Bronson actually has that motion.
const BRONSON_AFFILIATE_PCN_TABLE_ID = "tblXsKo89QNuRawBy";
const BRONSON_AFFILIATE_EOD_TABLE_ID = "tblezCVnizBHKPL4Q";

// Base44 + Wix affiliate-portal (team.aistorebuilder.com) payout data, one row
// per (Date, Brand), synced daily from the portal's Supabase backend by the
// n8n "Bronson · Base44/Wix Attribution Collector" workflow. This is the
// "what the affiliate network actually tracked and will pay us" side of the
// attribution rate; the Affiliate PCN table is the "what the team logged as
// closed" side. Brand is "base44" or "wix".
const BRONSON_AFFILIATE_PORTAL_DAILY_TABLE_ID = "tbl1Va2afCZAxj2SE";

export type BronsonAffiliateEodRow = {
  id: string;
  date: string | null;
  repName: string | null;
  outboundDials: number | null;
  pickups: number | null;
  softwarePitched: number | null;
  softwareClosed: number | null;
  highTicketCallsPitched: number | null;
  newHighTicketCallsBooked: number | null;
  highTicketCallsOnCalendar: number | null;
  highTicketCallsShowed: number | null;
  highTicketSetClosed: number | null;
  cashCollectedAffiliate: number | null;
  cashCollectedHighTicket: number | null;
  totalTalkTimeRaw: string | null;
  /** Self-booked high ticket calls the setter was given to reach out to. */
  selfBookedToReachOut?: number | null;
  /** How many of those self-booked leads the setter had a live conversation with. */
  selfBookedConnected?: number | null;
};

export async function getBronsonAffiliateEod(): Promise<BronsonAffiliateEodRow[]> {
  const records = await airtableListAll<Record<string, unknown>>(
    BRONSON_BASE_ID,
    BRONSON_AFFILIATE_EOD_TABLE_ID
  );

  return records.map((r) => {
    const f = r.fields;
    return {
      id: r.id,
      date: parseDateOnly(f.Date),
      repName: (f["Your name"] as string) ?? null,
      outboundDials: parseNumericText(f["Outbound dials"]),
      pickups: parseNumericText(f["Pick ups"]),
      softwarePitched: parseNumericText(f["Software pitched"]),
      softwareClosed: parseNumericText(f["software closed"]),
      highTicketCallsPitched: parseNumericText(f["high ticket call pitched"]),
      newHighTicketCallsBooked: parseNumericText(f["new high ticket calls booked"]),
      highTicketCallsOnCalendar: parseNumericText(f["calls on the calendar"]),
      highTicketCallsShowed: parseNumericText(f["calls showed"]),
      highTicketSetClosed: parseNumericText(f["set closed"]),
      cashCollectedAffiliate: parseNumericText(f["Cash collected affiliate"]),
      cashCollectedHighTicket: parseNumericText(f["cash collected high ticket"]),
      totalTalkTimeRaw: (f["total talk time"] as string) ?? null,
      selfBookedToReachOut: parseNumericText(f["Self-booked calls to reach out to"]),
      selfBookedConnected: parseNumericText(f["Self-booked leads connected"]),
    };
  });
}

export type BronsonAffiliatePcnRow = {
  id: string;
  date: string | null;
  repName: string | null;
  leadName: string | null;
  leadEmail: string | null;
  leadPhone?: string | null;
  software: string | null;
  plan: string | null;
  cpaCash: number | null;
  /** When the note was filed: orders a same-day close against a reactivation text. */
  createdTime: string;
};

export async function getBronsonAffiliatePcn(): Promise<BronsonAffiliatePcnRow[]> {
  const records = await airtableListAll<Record<string, unknown>>(
    BRONSON_BASE_ID,
    BRONSON_AFFILIATE_PCN_TABLE_ID
  );

  return records.map((r) => {
    const f = r.fields;
    return {
      id: r.id,
      date: parseDateOnly(f.Date),
      repName: (f["Full Name"] as string) ?? null,
      leadName: (f["Lead name"] as string) ?? null,
      leadEmail: (f["lead email"] as string) ?? null,
      leadPhone: (f["Phone Number"] as string) ?? null,
      software: (f["Which software"] as string) ?? null,
      plan: (f["Plan?"] as string) ?? null,
      cpaCash: bronsonLoggedCash((f["Which software"] as string) ?? null, parseNumericText(f["CPA (Payout / Cash Collected)"])),
      createdTime: r.createdTime,
    };
  });
}

const cortanaOrNone = (): Promise<CortanaData> =>
  cortanaData().catch((e) => {
    console.error("Cortana left out of the totals:", e);
    return { days: [], buyers: [] };
  });

/**
 * Affiliate PCN deals on their Eastern day, plus every email and 10-digit phone known to be a
 * paid lead. Low ticket buyers are always paid.
 */
export async function getBronsonAffiliateDeals(): Promise<{ deals: BronsonAffiliatePcnRow[]; paid: Set<string> }> {
  const [pcn, leads, cortana] = await Promise.all([getBronsonAffiliatePcn(), getLeads(), cortanaOrNone()]);
  const paid = [...leads.filter((l) => isPaidSource(l.source)), ...cortana.buyers].flatMap((p) => {
    const phone = (p.phone ?? "").replace(/\D/g, "");
    return [normalizeEmail(p.email), phone.length >= 10 ? phone.slice(-10) : null].filter((v): v is string => v !== null);
  });
  return { deals: pcn.map((d) => ({ ...d, date: rowEasternDate(d.date, d.createdTime) })), paid: new Set(paid) };
}

/** High ticket cash, revenue and closes per Eastern day, on the same rows Live Cash Today counts. */
export async function getBronsonHighTicketDays(): Promise<Map<string, Record<string, number>>> {
  const [notes, followUps, { paid }] = await Promise.all([
    airtableListAll<Record<string, unknown>>(BRONSON_BASE_ID, POST_CALL_NOTE_TABLE_ID),
    airtableListAll<Record<string, unknown>>(BRONSON_BASE_ID, FOLLOW_UP_PAYMENT_TABLE_ID),
    getBronsonAffiliateDeals(),
  ]);
  const isPaid = (email: unknown) => paid.has(normalizeEmail(typeof email === "string" ? email : null) ?? "-");
  return highTicketDays(
    [
      ...notes.map(({ fields: f, createdTime }) => ({
        date: rowEasternDate(f.Date, createdTime),
        cash: parseNumericText(f["Cash Collected"]),
        revenue: parseNumericText(f["Total Revenue"]),
        closed: CLOSED_OUTCOMES.includes(String(f["Call Outcome"] ?? "")),
        paid: isPaid(f["Email (Lead)"]),
      })),
      ...followUps.map(({ fields: f, createdTime }) => ({
        date: rowEasternDate(f["Payment Collected Date"], createdTime),
        cash: parseNumericText(f["Cash Collected"]),
        revenue: null,
        closed: false,
        paid: isPaid(f["Lead Email"]),
      })),
    ],
    FRONT_END_FROM,
    HIGH_TICKET_OVER,
  );
}

// Bronson's high-ticket closer EOD. Sparse (only days with HT deal activity),
// but it's the real source for high-ticket cash / revenue by day.
const BRONSON_EOD_CLOSER_TABLE_ID = "tbl0xIvtCZIjemZRZ";

export type BronsonEodCloserRow = {
  id: string;
  date: string | null;
  dealsClosed: number | null;
  offersMade: number | null;
  callsBooked: number | null;
  callsShowed: number | null;
  cancelledCalls?: number | null;
  cashCollectedHighTicket: number | null;
  revenueHighTicket: number | null;
  // Bronson AI ($97/mo), on Bronson's EOD Closer form only.
  bronsonAiSales?: number | null;
  bronsonAiCash?: number | null;
};

export async function getBronsonEodCloser(): Promise<BronsonEodCloserRow[]> {
  const records = await airtableListAll<Record<string, unknown>>(
    BRONSON_BASE_ID,
    BRONSON_EOD_CLOSER_TABLE_ID
  );

  return records.map((r) => {
    const f = r.fields;
    return {
      id: r.id,
      date: parseDateOnly(f.Date),
      dealsClosed: parseNumericText(f["Deals Closed"]),
      offersMade: parseNumericText(f["Offers Made"]),
      callsBooked: parseNumericText(f["Calls Booked"]),
      callsShowed: parseNumericText(f["Calls Showed"]),
      cancelledCalls: parseNumericText(f["Cancelled Calls"]),
      cashCollectedHighTicket: parseNumericText(f["Total Cash Collected"]),
      revenueHighTicket: parseNumericText(f["Total Revenue"]),
      bronsonAiSales: parseNumericText(f["Bronson AI Sales"]),
      bronsonAiCash: parseNumericText(f["Bronson AI Cash Collected"]),
    };
  });
}

export type AffiliatePortalDailyRow = {
  id: string;
  date: string | null;
  brand: string | null;
  purchases: number | null;
  signups: number | null;
  commission: number | null;
};

export async function getAffiliatePortalDaily(): Promise<AffiliatePortalDailyRow[]> {
  const records = await airtableListAll<Record<string, unknown>>(
    BRONSON_BASE_ID,
    BRONSON_AFFILIATE_PORTAL_DAILY_TABLE_ID
  );

  return records.map((r) => {
    const f = r.fields;
    return {
      id: r.id,
      date: parseDateOnly(f.Date),
      brand: (f.Brand as string) ?? null,
      purchases: parseNumericText(f.Purchases),
      signups: parseNumericText(f.Signups),
      commission: parseNumericText(f.Commission),
    };
  });
}
