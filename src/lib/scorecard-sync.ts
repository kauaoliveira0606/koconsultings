/**
 * Bronson's and Aaron's Airtable Scorecards without waiting for the Daily form (user, 2027-01-01):
 * every finished day gets a row with the front end numbers and Cortana's ad numbers.
 * Pure planning only; front-end.ts reads and writes.
 */
import type { CortanaDay, CortanaSource } from "./collectors";

/** Ticked on rows the job made, so it only ever removes its own. */
export const AUTO_ROW = "Auto-Filled Row";

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

/**
 * One day's ad and lead fields from Cortana. Paid is the total of every Meta campaign
 * (user, 2027-01-01: campaign level for the total); every source but Meta Ads is organic.
 * Frequency is Cortana's per campaign, each counted by its impressions, which is how
 * Cortana's own Meta Ads total comes out.
 * `leadsOptional` leaves the leads out when Cortana has none at all that day, so a day it
 * didn't track can't wipe typed ones.
 */
export function cortanaFields({ sources, campaigns }: CortanaDay, leadsOptional = false): Record<string, number | null> {
  if (!sources.length && !campaigns.length) return {};
  const sum = (rows: CortanaSource[], f: (r: CortanaSource) => number) => rows.reduce((n, r) => n + f(r), 0);
  const paid = sum(campaigns, (r) => r.leads);
  const organic = sum(sources.filter((s) => s.source.trim().toLowerCase() !== "meta ads"), (r) => r.leads);
  const leads: Record<string, number> = leadsOptional && !paid && !organic ? {} : { "Leads (Paid)": paid, "Leads (Organic)": organic };
  const spend = sum(campaigns, (r) => r.spend);
  if (spend <= 0) return leads;
  const impressions = sum(campaigns, (r) => r.impressions);
  const clicks = sum(campaigns, (r) => r.linkClicks);
  const views3s = sum(campaigns, (r) => r.video3s);
  const withFreq = campaigns.filter((r) => r.frequency !== null);
  return {
    ...leads,
    "Cost per Lead (Meta)": ratio(spend, paid),
    Frequency: ratio(sum(withFreq, (r) => r.frequency! * r.impressions), sum(withFreq, (r) => r.impressions)),
    "Ad Spend Meta": spend,
    "CPM's": ratio(spend * 1000, impressions),
    LCTR: ratio(clicks, impressions),
    "Cost per link click": ratio(spend, clicks),
    "Landing Page Connect Rate": ratio(sum(campaigns, (r) => r.lpViews), clicks),
    "Hook rate": ratio(views3s, impressions),
    "Hold Rate": ratio(sum(campaigns, (r) => r.thruplays), views3s),
  };
}

/** Aaron's names for Bronson's columns. His plain columns are organic. */
const AARON_COLUMNS: Record<string, string> = {
  "Affiliate – Sales (Paid)": "Sales - Low Ticket (Paid)",
  "Affiliate – Sales (Organic)": "Sales - Low Ticket",
  "Affiliate – People Sold (Paid)": "People sold (Paid)",
  "Affiliate – People Sold (Organic)": "People sold (Organic)",
  "Affiliate – Cash Collected (Paid)": "Cash collected - Low ticket (Paid)",
  "Affiliate – Cash Collected (Organic)": "Cash Collected - Low ticket",
  "High ticket cash collected (Paid)": "high Ticket Cash (Paid)",
  "High ticket revenue (Paid)": "High Ticket Revenue (Paid)",
  "High Ticket Deals Closed (Paid)": "High Ticket Closed (Paid)",
  "Cash collected (High Ticket)": "High Ticket Cash Collected",
  "Revenue (High Ticket)": "High TIcket Revenue",
};
/** Tools he doesn't sell have no column. */
const NOT_AARONS = /^(Wix Domain|Shopify|Constant Contact) – /;

export const aaronColumns = <T extends number | null>(fields: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(fields).filter(([k]) => !NOT_AARONS.test(k)).map(([k, v]) => [AARON_COLUMNS[k] ?? k, v]));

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
