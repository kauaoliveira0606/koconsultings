/**
 * Bronson's Airtable Scorecard without waiting for the Daily form (user, 2027-01-01):
 * every finished day gets a row with the front end numbers and Cortana's ad numbers.
 * Pure planning only; front-end.ts reads and writes.
 */
import type { CortanaSource } from "./collectors";

/** Ticked on rows the job made, so it only ever removes its own. */
export const AUTO_ROW = "Auto-Filled Row";

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

/**
 * One day's ad and lead fields from Cortana's traffic sources. "Meta Ads" is paid, every
 * other source is organic (user, 2027-01-01). Frequency and cost per lead are Cortana's
 * own metrics on the Meta Ads row; the rest is worked out the way the team types it.
 */
export function cortanaFields(sources: CortanaSource[]): Record<string, number | null> {
  if (!sources.length) return {};
  const meta = sources.find((s) => s.source.trim().toLowerCase() === "meta ads");
  const leads = {
    "Leads (Paid)": meta?.leads ?? 0,
    "Leads (Organic)": sources.reduce((n, s) => (s === meta ? n : n + s.leads), 0),
  };
  if (!meta || meta.spend <= 0) return leads;
  return {
    ...leads,
    "Cost per Lead (Meta)": meta.costPerLead,
    Frequency: meta.frequency,
    "Ad Spend Meta": meta.spend,
    "CPM's": ratio(meta.spend * 1000, meta.impressions),
    LCTR: ratio(meta.linkClicks, meta.impressions),
    "Cost per link click": ratio(meta.spend, meta.linkClicks),
    "Landing Page Connect Rate": ratio(meta.lpViews, meta.linkClicks),
    "Hook rate": ratio(meta.video3s, meta.impressions),
    "Hold Rate": ratio(meta.thruplays, meta.video3s),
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
