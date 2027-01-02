/**
 * The connection rate (Bronson and Aaron), straight from GHL (user, 2027-01-01: "tracked from ghl not
 * airtable"): of the leads who opted in on a day, how many had a call of a minute or more.
 * Low ticket buyers are their own group, by purchase day, and always paid (same day's
 * request). Pure math; ghl-connection.ts reads GHL.
 */
import { isDateInRange, type ResolvedRange } from "./date-range";
import { safeDivide } from "./metrics";

export type GhlLead = {
  id: string;
  /** Day they came in. */
  date: string;
  tags: string[];
  /** Day of their latest 1+ minute call. */
  lastCall: string | null;
  /** Day they bought the AI Store Unlock. */
  bought: string | null;
  /** A US or Canada number: the only ones GHL can call. */
  usa: boolean;
};
/** Caribbean countries that share +1. GHL blocks them: 88 of 88 calls failed Dec 31 - Jan 1. */
const CARIBBEAN = new Set("242 246 264 268 284 345 441 473 649 658 664 721 758 767 784 809 829 849 868 869 876".split(" "));

/** US and Canada numbers (+1, Caribbean left out). */
export function isUsaNumber(phone: string | null | undefined): boolean {
  const raw = (phone ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  const national = digits.length === 11 && digits[0] === "1" ? digits.slice(1) : digits.length === 10 && !raw.startsWith("+") ? digits : null;
  return national !== null && !CARIBBEAN.has(national.slice(0, 3));
}

/** Every lead, for the close rates, and US leads only, for the connection rate (user, 2027-01-01). */
export type GhlConnection = { all: Map<string, ConnectionDay>; usa: Map<string, ConnectionDay> };

type Count = { leads: number; connected: number };
/** `total`, `paid` and `organic` are every lead; `paidOptIns` leaves the buyers out; `buyers` are by purchase day. */
const KEYS = ["total", "paid", "organic", "paidOptIns", "buyers"] as const;
type Key = (typeof KEYS)[number];
export type ConnectionDay = Record<Key, Count>;

/** ecom-mba.com/ai leads carry "Meta Ads" on top of "Base44 Organic", so paid wins. "remote quiz" is Aaron's quiz, always paid like /ai. */
export const PAID_TAGS = ["meta ads", "base44 paid", "remote quiz"];

export function connectionByDay(leads: GhlLead[]): Map<string, ConnectionDay> {
  const days = new Map<string, ConnectionDay>();
  const add = (date: string, keys: Key[], connected: boolean) => {
    const d = days.get(date) ?? (Object.fromEntries(KEYS.map((k) => [k, { leads: 0, connected: 0 }])) as ConnectionDay);
    for (const k of keys) {
      d[k].leads += 1;
      if (connected) d[k].connected += 1;
    }
    days.set(date, d);
  };
  for (const l of leads) {
    // Only a call on or after the purchase reached them as a buyer.
    if (l.bought) add(l.bought, ["buyers"], l.lastCall !== null && l.lastCall >= l.bought);
    const paid = !!l.bought || l.tags.some((t) => PAID_TAGS.includes(t));
    if (!l.tags.includes("base44 organic") && !l.tags.some((t) => PAID_TAGS.includes(t))) continue;
    add(l.date, ["total", ...(!paid ? (["organic"] as const) : l.bought ? (["paid"] as const) : (["paid", "paidOptIns"] as const))], l.lastCall !== null);
  }
  return days;
}

export type ConnectionTotal = { optIns: number; connected: number; rate: number | null };

export function connectionTotals(days: Map<string, ConnectionDay>, range: ResolvedRange): Record<Key, ConnectionTotal> {
  const inRange = [...days].filter(([d]) => isDateInRange(d, range)).map(([, v]) => v);
  return Object.fromEntries(
    KEYS.map((k) => {
      const optIns = inRange.reduce((n, d) => n + d[k].leads, 0);
      const connected = inRange.reduce((n, d) => n + d[k].connected, 0);
      return [k, { optIns, connected, rate: safeDivide(connected, optIns || null) }];
    }),
  ) as Record<Key, ConnectionTotal>;
}
