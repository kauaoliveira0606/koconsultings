/** Loads Bronson's front end numbers (see front-end-metrics.ts) and writes them to the Airtable Scorecard. */
import { airtableListAll, airtableListFresh } from "@/lib/airtable/client";
import { BRONSON_BASE_ID, BRONSON_TABLE_IDS, getBronsonAffiliatePcn, getMarketingDailyMetrics } from "@/lib/airtable/tables";
import { getAdsDaily } from "@/lib/ads-cortana";
import { getWhopPaymentsOrThrow } from "@/lib/bronson-whop";
import { easternDateString } from "@/lib/date-range";
import { FRONT_END_FROM, FRONT_END_METRICS, frontEndStats, type FrontEndData } from "@/lib/front-end-metrics";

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
  for (const r of ads) if (r.level === "campaign") spend.set(r.date, (spend.get(r.date) ?? 0) + r.spend);
  for (const r of marketing) if (r.date && r.adSpendMeta !== null) spend.set(r.date, r.adSpendMeta);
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

/**
 * Writes each day's numbers on that day's Scorecard row. It never creates a row:
 * the team's daily form does, and the next run fills it in.
 */
export async function syncFrontEndToScorecard() {
  const table = BRONSON_TABLE_IDS.marketingDailyMetrics;
  const [data, rows] = await Promise.all([
    getFrontEndData(),
    airtableListFresh<Record<string, unknown>>(BRONSON_BASE_ID, table, { filterByFormula: `NOT(IS_BEFORE({Date}, "${FRONT_END_FROM}"))` }),
  ]);
  const seen = new Set<string>();
  const updates: { id: string; fields: Record<string, number | null> }[] = [];
  for (const r of rows) {
    const date = String(r.fields.Date ?? "").slice(0, 10);
    if (!date || seen.has(date)) continue;
    seen.add(date);
    const stats = frontEndStats(data, { start: date, end: date });
    const fields: Record<string, number | null> = {};
    for (const m of FRONT_END_METRICS) {
      const value = stats[m.key] === null ? null : Math.round(stats[m.key]! * 10_000) / 10_000;
      const now = typeof r.fields[m.field] === "number" ? (r.fields[m.field] as number) : null;
      if (now !== value) fields[m.field] = value;
    }
    if (Object.keys(fields).length) updates.push({ id: r.id, fields });
  }
  for (let i = 0; i < updates.length; i += 10) await write(table, "PATCH", { records: updates.slice(i, i + 10) });
  return { days: seen.size, updated: updates.length };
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
