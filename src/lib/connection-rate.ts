/**
 * Bronson's connection rate, straight from GHL (user, 2027-01-01: "tracked from ghl not
 * airtable"): of the leads who opted in on a day, how many had a call of a minute or more.
 * Pure math; ghl-connection.ts reads GHL.
 */
import { isDateInRange, type ResolvedRange } from "./date-range";
import { safeDivide } from "./metrics";

export type GhlLead = { id: string; date: string; tags: string[]; connected: boolean };
type Count = { leads: number; connected: number };
/** Paid and organic are null on days GHL can't tell them apart. */
export type ConnectionDay = { total: Count; paid: Count | null; organic: Count | null };

/** /ai leads went in as "Base44 Organic" even when an ad brought them, until they got the "Meta Ads" tag. */
const AI_LEADS_FROM = "2026-12-30";
const META_TAG_FROM = "2027-01-02";
export const splitKnown = (date: string) => date < AI_LEADS_FROM || date >= META_TAG_FROM;

const PAID_TAGS = ["meta ads", "base44 paid"];

export function connectionByDay(leads: GhlLead[]): Map<string, ConnectionDay> {
  const days = new Map<string, ConnectionDay>();
  const zero = (): Count => ({ leads: 0, connected: 0 });
  for (const l of leads) {
    const paid = l.tags.some((t) => PAID_TAGS.includes(t));
    if (!paid && !l.tags.includes("base44 organic")) continue;
    const split = splitKnown(l.date);
    const d = days.get(l.date) ?? { total: zero(), paid: split ? zero() : null, organic: split ? zero() : null };
    for (const c of [d.total, paid ? d.paid : d.organic]) {
      if (!c) continue;
      c.leads += 1;
      if (l.connected) c.connected += 1;
    }
    days.set(l.date, d);
  }
  return days;
}

export type ConnectionTotal = { optIns: number | null; connected: number | null; rate: number | null };

export function connectionTotals(days: Map<string, ConnectionDay>, range: ResolvedRange): Record<"total" | "paid" | "organic", ConnectionTotal> {
  const inRange = [...days].filter(([d]) => isDateInRange(d, range)).map(([, v]) => v);
  const sum = (k: "total" | "paid" | "organic"): ConnectionTotal => {
    const known = inRange.map((d) => d[k]).filter((c): c is Count => c !== null);
    if (!known.length) return { optIns: null, connected: null, rate: null };
    const optIns = known.reduce((n, c) => n + c.leads, 0);
    const connected = known.reduce((n, c) => n + c.connected, 0);
    return { optIns, connected, rate: safeDivide(connected, optIns || null) };
  };
  return { total: sum("total"), paid: sum("paid"), organic: sum("organic") };
}
