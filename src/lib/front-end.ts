/** Loads Bronson's front end numbers (see front-end-metrics.ts) and writes both offers' Airtable Scorecards. */
import { airtableListAll, airtableListFresh } from "@/lib/airtable/client";
import { BRONSON_BASE_ID, BRONSON_TABLE_IDS, getBookings, getBronsonAffiliateDeals, getBronsonAffiliatePcn, getBronsonHighTicketDays, getMarketingDailyMetrics, getPostCallNotes } from "@/lib/airtable/tables";
import { AARON_BASE_ID, AARON_TABLE_IDS, AARON_VISITORS_TABLE_ID } from "@/lib/airtable/tables-aaron";
import { aaronScorecardDays } from "@/lib/aaron-scorecard";
import { affiliateDay } from "@/lib/affiliate-payouts";
import { getAdsDaily } from "@/lib/ads-cortana";
import { highTicketBookings } from "@/lib/bronson-funnel";
import { cortanaData, readCortana, type CortanaData } from "@/lib/cortana-data";
import { easternDateString, isDateInRange, type ResolvedRange } from "@/lib/date-range";
import { FRONT_END_FROM, FRONT_END_METRICS, closesFrom, frontEndStats, type FrontEndData } from "@/lib/front-end-metrics";
import { CLOSED_OUTCOMES } from "@/lib/sales-cycle";
import { cortanaFields, planSync, type DayValues, type SheetRow } from "@/lib/scorecard-sync";

const VISITORS_TABLE = "tblSFOcWvnhQMeTq9";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

async function frontEndData(cortana: CortanaData): Promise<FrontEndData> {
  const [affiliate, notes, visits, marketing, booked] = await Promise.all([
    getBronsonAffiliatePcn(),
    getPostCallNotes(),
    airtableListAll<Record<string, unknown>>(BRONSON_BASE_ID, VISITORS_TABLE),
    getMarketingDailyMetrics(),
    getBookings(),
  ]);
  const visitors = new Map<string, number>();
  const checkouts = new Map<string, number>();
  for (const { fields: f } of visits) {
    const d = String(f.Date ?? "");
    if (!d) continue;
    visitors.set(d, (visitors.get(d) ?? 0) + num(f.Visitors));
    checkouts.set(d, (checkouts.get(d) ?? 0) + num(f.Checkouts));
  }
  const days: FrontEndData["days"] = new Map();
  for (const [date, { sources, campaigns }] of cortana.days) {
    const spend = campaigns.reduce((n, c) => n + c.spend, 0);
    const sum = (k: "orders" | "orderCash") => sources.reduce((n, s) => n + s[k], 0);
    // Cortana's spend first; the Daily form only covers days Cortana has none for.
    const typed = marketing.find((r) => r.date === date && r.adSpendMeta !== null)?.adSpendMeta ?? 0;
    days.set(date, { orders: sum("orders"), cash: sum("orderCash"), spend: spend || typed });
  }
  return {
    days,
    visitors,
    checkouts,
    closes: closesFrom(notes),
    clients: notes.filter((n) => CLOSED_OUTCOMES.includes(n.callOutcome ?? "")).map((n) => ({ date: n.date, email: n.leadEmail })),
    // The same bookings the High Ticket rows count: no cancellations, no masterclass leftovers.
    bookings: highTicketBookings(booked).filter((b) => !b.canceled && b.funnel !== "VSL").map((b) => ({ date: b.bookedDate, email: b.email ?? null })),
    buyers: cortana.buyers,
    affiliate: affiliate.map((a) => ({ date: a.date, email: a.leadEmail, phone: a.leadPhone })),
  };
}

export async function getFrontEndData(): Promise<FrontEndData> {
  return frontEndData(await cortanaData());
}

/** The ad numbers on the Overview, under the same names as the Airtable Scorecard columns. Before Cortana took over, organic leads are the typed ones. */
export async function getAdNumbers(range: ResolvedRange): Promise<Record<string, number | null>> {
  const [cortana, older, marketing] = await Promise.all([cortanaData(), getAdsDaily(), getMarketingDailyMetrics()]);
  const live = cortana.days.filter(([d]) => isDateInRange(d, range)).map(([, d]) => d);
  const before = (d: string | null): d is string => !!d && d < FRONT_END_FROM && isDateInRange(d, range);
  const row = { frequency: null, orders: 0, orderCash: 0, spend: 0, impressions: 0, linkClicks: 0, lpViews: 0, video3s: 0, thruplays: 0 };
  return cortanaFields({
    campaigns: [...live.flatMap((d) => d.campaigns), ...older.filter((r) => r.level === "campaign" && before(r.date)).map((r) => ({ ...row, ...r, source: r.name }))],
    sources: [
      ...live.flatMap((d) => d.sources),
      ...marketing.filter((r) => before(r.date)).map((r) => ({ ...row, source: "Typed", leads: r.optInsOrganic ?? r.webinarOptInsOrganic ?? 0 })),
    ],
  });
}

async function write(table: string, method: "PATCH" | "POST", body: unknown, baseId = BRONSON_BASE_ID) {
  const res = await fetch(`https://api.airtable.com/v0/${baseId}/${table}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.AIRTABLE_PAT}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Airtable ${table} ${method} failed (${res.status}) ${(await res.text()).slice(0, 200)}`);
}

async function remove(table: string, id: string, baseId: string) {
  const res = await fetch(`https://api.airtable.com/v0/${baseId}/${table}/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${process.env.AIRTABLE_PAT}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`Airtable ${table} DELETE failed (${res.status})`);
}

/**
 * Fills the Airtable Scorecard: the front end numbers, the affiliate numbers from the
 * Affiliate PCN (affiliate-payouts.ts) and Cortana's ad and lead numbers,
 * on the team's row when the Daily form is in, otherwise on a row of its own (scorecard-sync.ts).
 */
export async function syncFrontEndToScorecard(now = new Date()) {
  const table = BRONSON_TABLE_IDS.marketingDailyMetrics;
  const [cortana, rows] = await Promise.all([
    readCortana(),
    airtableListFresh<Record<string, unknown>>(BRONSON_BASE_ID, table, { filterByFormula: `NOT(IS_BEFORE({Date}, "${FRONT_END_FROM}"))` }),
  ]);
  const [data, { deals, paid }, highTicket] = await Promise.all([frontEndData(cortana), getBronsonAffiliateDeals(), getBronsonHighTicketDays()]);
  const today = easternDateString(now);
  const days: DayValues[] = cortana.days.map(([date, day]) => {
    const stats = frontEndStats(data, { start: date, end: date });
    const affiliate = affiliateDay(deals, date, paid);
    return {
      date,
      create: date < today,
      live: {
        ...Object.fromEntries(FRONT_END_METRICS.map((m) => [m.field, stats[m.key]])),
        ...affiliate.live,
        // Next to the "Affiliate –" columns. Paid only: low ticket has no organic traffic.
        "Low Ticket – Sales (Paid)": stats.sales,
        "Low Ticket – People Sold (Paid)": data.buyers.filter((b) => b.date === date).length,
        "Low Ticket – Cash Collected (Paid)": stats.cash,
      },
      ads: { ...affiliate.typed, ...highTicket.get(date), ...(date < today ? cortanaFields(day) : {}) },
    };
  });
  return fillScorecard(BRONSON_BASE_ID, table, rows, days);
}

/** The same for Aaron, from his own sources (aaron-scorecard.ts). */
export async function syncAaronScorecard() {
  const table = AARON_TABLE_IDS.marketingDailyMetrics;
  const [days, rows] = await Promise.all([
    aaronScorecardDays(),
    airtableListFresh<Record<string, unknown>>(AARON_BASE_ID, table, { filterByFormula: `NOT(IS_BEFORE({Date}, "${FRONT_END_FROM}"))` }),
  ]);
  return fillScorecard(AARON_BASE_ID, table, rows, days);
}

async function fillScorecard(baseId: string, table: string, rows: SheetRow[], days: DayValues[]) {
  const plan = planSync(rows, days);
  for (let i = 0; i < plan.create.length; i += 10) await write(table, "POST", { records: plan.create.slice(i, i + 10) }, baseId);
  for (let i = 0; i < plan.update.length; i += 10) await write(table, "PATCH", { records: plan.update.slice(i, i + 10) }, baseId);
  for (const id of plan.remove) await remove(table, id, baseId);
  return { days: days.length, created: plan.create.length, updated: plan.update.length, removed: plan.remove.length };
}

const COUNTERS = {
  bronson: { baseId: BRONSON_BASE_ID, table: VISITORS_TABLE },
  aaron: { baseId: AARON_BASE_ID, table: AARON_VISITORS_TABLE_ID },
};

/** One more unique visitor today on ecom-mba.com/ai or Aaron's remotesaleshq.io/remote, or one more who opened the checkout. */
export async function countVisitor(offer: keyof typeof COUNTERS, field: "Visitors" | "Checkouts") {
  const { baseId, table } = COUNTERS[offer];
  const date = easternDateString();
  const [row] = await airtableListFresh<Record<string, unknown>>(baseId, table, { filterByFormula: `{Key} = "${date}"` });
  await write(table, "PATCH", {
    performUpsert: { fieldsToMergeOn: ["Key"] },
    records: [{ fields: { Key: date, Date: date, [field]: num(row?.fields[field]) + 1 } }],
  }, baseId);
}
