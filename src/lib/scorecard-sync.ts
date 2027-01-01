/**
 * Bronson's Airtable Scorecard without waiting for the Daily form (user, 2027-01-01):
 * every finished day gets a row with the front end numbers and Cortana's ad numbers.
 * Pure planning only; front-end.ts reads and writes.
 */
import type { AdsDailyRow } from "./ads-cortana";

/** Ticked on rows the job made, so it only ever removes its own. */
export const AUTO_ROW = "Auto-Filled Row";

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const total = (rows: AdsDailyRow[], k: "spend" | "impressions" | "linkClicks" | "lpViews" | "video3s" | "thruplays") =>
  rows.reduce((n, r) => n + r[k], 0);

/**
 * One day's ad fields from Cortana campaigns, worked out the way the team types them
 * (checked against the form, Nov 15 to Dec 30 2026). Frequency is Cortana's campaign
 * number; with several campaigns running, each counts by its impressions.
 */
export function adFields(rows: AdsDailyRow[]): Record<string, number | null> {
  const day = rows.filter((r) => r.level === "campaign");
  const spend = total(day, "spend");
  if (spend <= 0) return {};
  const impressions = total(day, "impressions");
  const clicks = total(day, "linkClicks");
  const views3s = total(day, "video3s");
  const withFreq = day.filter((r) => r.frequency !== null && r.impressions > 0);
  const cpm = ratio(spend * 1000, impressions);
  return {
    "Ad Spend Meta": spend,
    "CPM's": cpm,
    LCTR: ratio(clicks, impressions),
    "Cost per link click": ratio(spend, clicks),
    "Landing Page Connect Rate": ratio(total(day, "lpViews"), clicks),
    "Hook rate": ratio(views3s, impressions),
    "Hold Rate": ratio(total(day, "thruplays"), views3s),
    Frequency: ratio(withFreq.reduce((n, r) => n + r.frequency! * r.impressions, 0), total(withFreq, "impressions")),
  };
}

/** Meta Ads leads are paid, every other source is organic (user, 2027-01-01). Cost per lead is Meta spend over Meta leads. */
export function leadFields(sources: { source: string; leads: number }[], spend: number | null): Record<string, number | null> {
  if (!sources.length) return {};
  const isMeta = (s: string) => s.trim().toLowerCase() === "meta ads";
  const count = (meta: boolean) => sources.filter((s) => isMeta(s.source) === meta).reduce((n, s) => n + s.leads, 0);
  const paid = count(true);
  return {
    "Leads (Paid)": paid,
    "Leads (Organic)": count(false),
    "Cost per Lead (Meta)": spend ? ratio(spend, paid) : null,
  };
}

export type SheetRow = { id: string; fields: Record<string, unknown> };
export type DayValues = {
  date: string;
  /** Make the day's row if nobody has. Only for finished days. */
  create: boolean;
  /** Front end numbers: always kept equal to these. */
  live: Record<string, number | null>;
  /** Cortana wins over what the team typed (user, 2027-01-01). Where Cortana has nothing, typed stays. */
  ads: Record<string, number | null>;
};
export type SyncPlan = {
  create: { fields: Record<string, unknown> }[];
  update: { id: string; fields: Record<string, number | null> }[];
  remove: string[];
};

const blank = (v: unknown) => v === undefined || v === null || v === "" || v === false;
const round = (v: number | null) => (v === null ? null : Math.round(v * 10_000) / 10_000);

export function planSync(rows: SheetRow[], days: DayValues[]): SyncPlan {
  const plan: SyncPlan = { create: [], update: [], remove: [] };
  for (const d of days) {
    const same = rows.filter((r) => String(r.fields.Date ?? "").slice(0, 10) === d.date);
    const typed = same.filter((r) => r.fields[AUTO_ROW] !== true);
    const auto = same.filter((r) => r.fields[AUTO_ROW] === true);
    const target = typed[0] ?? auto[0];
    const live = Object.entries(d.live).map(([k, v]) => [k, round(v)] as const);
    const fill = Object.entries(d.ads).map(([k, v]) => [k, round(v)] as const).filter(([, v]) => v !== null);
    if (!target) {
      if (d.create) plan.create.push({ fields: { Date: d.date, [AUTO_ROW]: true, ...Object.fromEntries([...live.filter(([, v]) => v !== null), ...fill]) } });
      continue;
    }
    const fields = Object.fromEntries([
      ...live.filter(([k, v]) => (typeof target.fields[k] === "number" ? target.fields[k] : null) !== v),
      ...fill.filter(([k, v]) => round(typeof target.fields[k] === "number" ? target.fields[k] : null) !== v),
    ]);
    if (Object.keys(fields).length) plan.update.push({ id: target.id, fields });
    // The form came in: drop the placeholder, unless a person typed anything on it.
    if (typed.length) {
      const ours = new Set(["Date", "Created", AUTO_ROW, ...Object.keys(d.live), ...fill.map(([k]) => k)]);
      for (const r of auto) if (Object.entries(r.fields).every(([k, v]) => ours.has(k) || blank(v))) plan.remove.push(r.id);
    }
  }
  return plan;
}
