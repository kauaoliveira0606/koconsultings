/** Loads Bronson's front end numbers (see front-end-metrics.ts) and writes them to the Airtable Scorecard. */
import { airtableListAll, airtableListFresh } from "@/lib/airtable/client";
import { BRONSON_BASE_ID, BRONSON_TABLE_IDS, getBronsonAffiliatePcn, getMarketingDailyMetrics } from "@/lib/airtable/tables";
import { getAdsDaily } from "@/lib/ads-cortana";
import { cortanaLeadsBySource } from "@/lib/collectors";
import { getWhopPaymentsOrThrow } from "@/lib/bronson-whop";
import { addDaysToDateString, easternDateString } from "@/lib/date-range";
import { FRONT_END_FROM, FRONT_END_METRICS, frontEndStats, type FrontEndData } from "@/lib/front-end-metrics";
import { adFields, leadFields, planSync, type DayValues } from "@/lib/scorecard-sync";

const VISITORS_TABLE = "tblSFOcWvnhQMeTq9";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export async function getFrontEndData(): Promise<FrontEndData> {
  const [payments, affiliate, visits, marketing, ads] = await Promise.all([
    getWhopPaymentsOrThrow(),
    getBronsonAffiliatePcn(),
    airtableListAll<Record<string, unknown>>(BRONSON_BASE_ID, VISITORS_TABLE),
    getMarketingDailyMetrics(),
    getAdsDaily(),
  ]);
  const visitors = new Map<string, number>();
  for (const { fields: f } of visits) {
    const d = String(f.Date ?? "");
    if (d) visitors.set(d, (visitors.get(d) ?? 0) + num(f.Visitors));
  }
  const spend = new Map<string, number>();
  // Cortana first; the form only covers days Cortana has no spend for.
  for (const r of ads) if (r.level === "campaign") spend.set(r.date, (spend.get(r.date) ?? 0) + r.spend);
  for (const r of marketing) if (r.date && r.adSpendMeta !== null && !spend.get(r.date)) spend.set(r.date, r.adSpendMeta);
  return { payments, affiliate, visitors, spend };
}

const API = `https://api.airtable.com/v0/${BRONSON_BASE_ID}`;
async function write(table: string, method: "PATCH" | "POST", body: unknown) {
  const res = await fetch(`${API}/${table}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.AIRTABLE_PAT}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Airtable ${table} ${method} failed (${res.status}) ${(await res.text()).slice(0, 200)}`);
}

async function remove(table: string, id: string) {
  const res = await fetch(`${API}/${table}/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${process.env.AIRTABLE_PAT}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`Airtable ${table} DELETE failed (${res.status})`);
}

/**
 * Fills the Airtable Scorecard: the front end numbers and Cortana's ad numbers, on the
 * team's row when the Daily form is in, otherwise on a row of its own (scorecard-sync.ts).
 */
export async function syncFrontEndToScorecard(now = new Date()) {
  const table = BRONSON_TABLE_IDS.marketingDailyMetrics;
  const [data, ads, rows] = await Promise.all([
    getFrontEndData(),
    getAdsDaily(),
    airtableListFresh<Record<string, unknown>>(BRONSON_BASE_ID, table, { filterByFormula: `NOT(IS_BEFORE({Date}, "${FRONT_END_FROM}"))` }),
  ]);
  const today = easternDateString(now);
  const days: DayValues[] = [];
  // Leads can still come in late, so the last three finished days are read again each run.
  const leadsFrom = addDaysToDateString(today, -3);
  for (let date = FRONT_END_FROM; date <= today; date = addDaysToDateString(date, 1)) {
    const done = date < today;
    const stats = frontEndStats(data, { start: date, end: date });
    const ad = done ? adFields(ads.filter((r) => r.date === date)) : {};
    const leads =
      done && date >= leadsFrom
        ? await cortanaLeadsBySource(date).catch((e) => {
            console.error(`Cortana leads ${date}`, e);
            return [];
          })
        : [];
    days.push({
      date,
      create: done,
      live: Object.fromEntries(FRONT_END_METRICS.map((m) => [m.field, stats[m.key]])),
      ads: { ...ad, ...leadFields(leads, ad["Ad Spend Meta"] ?? null) },
    });
  }
  const plan = planSync(rows, days);
  for (let i = 0; i < plan.create.length; i += 10) await write(table, "POST", { records: plan.create.slice(i, i + 10) });
  for (let i = 0; i < plan.update.length; i += 10) await write(table, "PATCH", { records: plan.update.slice(i, i + 10) });
  for (const id of plan.remove) await remove(table, id);
  return { days: days.length, created: plan.create.length, updated: plan.update.length, removed: plan.remove.length };
}

/** One more unique visitor on ecom-mba.com/ai today. */
export async function countVisitor() {
  const date = easternDateString();
  const [row] = await airtableListFresh<Record<string, unknown>>(BRONSON_BASE_ID, VISITORS_TABLE, { filterByFormula: `{Key} = "${date}"` });
  await write(VISITORS_TABLE, "PATCH", {
    performUpsert: { fieldsToMergeOn: ["Key"] },
    records: [{ fields: { Key: date, Date: date, Visitors: num(row?.fields.Visitors) + 1 } }],
  });
}
