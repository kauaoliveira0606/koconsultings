/**
 * Close rate counts individual people closed, not deals (user, 2026-12-28): one
 * buyer who takes Base44, GoHighLevel and Shopify is three deals but one close.
 *
 * The buyer's identity comes from the Affiliate PCN, one row per deal, and the
 * paid / organic side from that buyer's own opt-in, so it sits on the same tag as
 * the connected calls it is divided by.
 */
import { isOrganicSource, isPaidSource, lookupSource, type LeadSourceLookup } from "@/lib/airtable/lead-source-lookup";

export type ClosedDeal = {
  date: string;
  /** Same value for every deal of one buyer. */
  person: string;
  /** Lower-cased setter name. */
  rep: string;
  source: "Paid" | "Organic" | null;
};

type PcnRow = {
  id: string;
  date: string | null;
  repName: string | null;
  leadName: string | null;
  leadEmail: string | null;
};

const clean = (s: string | null) => (s ?? "").trim().toLowerCase().replace(/^mailto:/, "").replace(/\s+/g, " ");

/** Pass the lead lookup only where the Leads table can place a buyer; without it `source` stays null. */
export function closedDeals(pcn: PcnRow[], leads?: LeadSourceLookup): ClosedDeal[] {
  return pcn.flatMap((r) => {
    if (!r.date) return [];
    const email = clean(r.leadEmail);
    const source = leads ? lookupSource(leads, r.leadEmail) : null;
    return {
      date: r.date,
      person: email.includes("@") ? email : clean(r.leadName) || r.id,
      rep: clean(r.repName),
      source: isPaidSource(source) ? "Paid" : isOrganicSource(source) ? "Organic" : null,
    };
  });
}

/** Individual people in a set of deals. */
export const peopleCount = (deals: ClosedDeal[]): number => new Set(deals.map((d) => d.person)).size;

/**
 * People closed for a close rate over pickups. Only days with an EOD count, so both
 * sides describe the same calls; a day whose closes have no PCN keeps the EOD number.
 */
export function peopleClosedOnEods(
  eods: { date: string | null; softwareClosed: number | null }[],
  deals: ClosedDeal[],
): number | null {
  const closedByDay = new Map<string, number | null>();
  for (const r of eods) {
    if (!r.date) continue;
    const prev = closedByDay.get(r.date) ?? null;
    closedByDay.set(r.date, r.softwareClosed === null ? prev : (prev ?? 0) + r.softwareClosed);
  }
  const counted = deals.filter((d) => closedByDay.has(d.date));
  const pcnDays = new Set(counted.map((d) => d.date));
  const unlogged = [...closedByDay].filter(([day, n]) => n !== null && !pcnDays.has(day));
  if (counted.length === 0 && unlogged.length === 0) return null;
  return peopleCount(counted) + unlogged.reduce((t, [, n]) => t + (n ?? 0), 0);
}
