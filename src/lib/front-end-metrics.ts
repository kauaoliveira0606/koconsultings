/**
 * Bronson's front end: the $20 AI Store Unlock on ecom-mba.com/ai and its two order
 * bumps. Only Cortana and Airtable feed it, never Whop (user, 2027-01-01): orders, cash,
 * buyers and ad spend from Cortana, affiliate upsells from the Affiliate PCN, visitors
 * from the page's own counter in Airtable.
 */
import { normalizeEmail } from "./airtable/lead-source-lookup";
import { addDaysToDateString, easternDateString, isDateInRange, type ResolvedRange } from "./date-range";
import type { StatFormat } from "./format";
import { safeDivide } from "./metrics";
import type { ScorecardGroup } from "./weekly-scorecard";

/** AI Store Unlock, Email Template Vault, Ads A-Z. Cortana gives a day's payment count and cash, and the prices tell them apart. */
export const PRICES = { unlock: 20, bump1: 29, bump2: 49 };

/** First front end sale. Earlier ad spend went to other funnels, so it stays out of CAC. */
export const FRONT_END_FROM = "2026-12-31";
/** First full day the page counted its visitors. */
export const VISITORS_FROM = "2027-01-02";

type Person = { date: string | null; email: string | null; phone?: string | null };
export type FrontEndData = {
  /** Cortana per day: payments under its `high_ticket` event, their cash, and ad spend. */
  days: Map<string, { orders: number; cash: number; spend: number }>;
  /** AI Store Unlock buyers in Cortana. */
  buyers: Person[];
  /** Affiliate PCN rows. */
  affiliate: Person[];
  /** High ticket closes from the Post Call Note. Cortana files them under the same event, so they are taken out. */
  closes: { date: string; amounts: number[] }[];
  /** Unique visitors per Eastern day. */
  visitors: Map<string, number>;
};

export type FrontEndStats = {
  conversionRate: number | null;
  bump1Rate: number | null;
  bump2Rate: number | null;
  sales: number | null;
  aov: number | null;
  cash: number | null;
  affiliateRate: number | null;
  cac: number | null;
};

const phoneKey = (p: string | null | undefined) => {
  const digits = (p ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
};

type Orders = { unlock: number; bump1: number; bump2: number };

/** The one mix of unlocks and bumps that makes this many payments and this much cash. A bump needs an unlock. */
function mixes(count: number, cash: number): Orders[] {
  const out: Orders[] = [];
  for (let bump2 = 0; bump2 * 2 <= count; bump2++) {
    for (let bump1 = 0; bump1 + bump2 <= count; bump1++) {
      const unlock = count - bump1 - bump2;
      if (bump1 > unlock || bump2 > unlock) continue;
      const total = unlock * PRICES.unlock + bump1 * PRICES.bump1 + bump2 * PRICES.bump2;
      // Cortana rounds each payment, so allow a few cents apiece.
      if (Math.abs(total - cash) <= 0.05 * count) out.push({ unlock, bump1, bump2 });
    }
  }
  return out;
}

/** A day's orders, with high ticket closes taken out. Null when the numbers don't add up to one clear answer. */
export function dayOrders(count: number, cash: number, closes: number[][] = [], buyers?: number): Orders | null {
  if (!count) return { unlock: 0, bump1: 0, bump2: 0 };
  let left = [{ count, cash }];
  for (const amounts of closes.slice(0, 6)) left = left.flatMap((l) => [l, ...amounts.map((a) => ({ count: l.count - 1, cash: l.cash - a }))]).filter((l) => l.count >= 0 && l.cash >= -1);
  const found = new Map(left.flatMap((l) => mixes(l.count, l.cash)).map((m) => [JSON.stringify(m), m]));
  const all = [...found.values()];
  if (all.length === 1) return all[0];
  const agreed = all.filter((m) => m.unlock === buyers);
  return agreed.length === 1 ? agreed[0] : null;
}

export function frontEndStats(data: FrontEndData, range: ResolvedRange): FrontEndStats {
  const inRange = (d: string | null): d is string => !!d && d >= FRONT_END_FROM && isDateInRange(d, range);
  const buyers = data.buyers.filter((b) => inRange(b.date));

  const sum = { unlock: 0, bump1: 0, bump2: 0 };
  let spend = 0;
  let visitors = 0;
  let counted = 0;
  let clear = true;
  for (const [date, d] of data.days) {
    if (!inRange(date)) continue;
    spend += d.spend;
    // A close can reach Cortana the day before or after the note's date.
    const near = data.closes.filter((c) => c.date >= addDaysToDateString(date, -1) && c.date <= addDaysToDateString(date, 1)).map((c) => c.amounts);
    const o = dayOrders(d.orders, d.cash, near, buyers.filter((b) => b.date === date).length);
    if (!o) {
      clear = false;
      continue;
    }
    for (const k of ["unlock", "bump1", "bump2"] as const) sum[k] += o[k];
    // Only days with a visitor count, so sales from before it never inflate the rate.
    const v = date >= VISITORS_FROM ? (data.visitors.get(date) ?? 0) : 0;
    visitors += v;
    if (v) counted += o.unlock;
  }

  const upsold = buyers.filter((b) => {
    const email = normalizeEmail(b.email);
    const phone = phoneKey(b.phone);
    return data.affiliate.some(
      (a) => !!a.date && a.date >= b.date! && ((email !== null && normalizeEmail(a.email) === email) || (phone !== null && phoneKey(a.phone) === phone)),
    );
  }).length;
  const affiliateRate = safeDivide(upsold, buyers.length || null);

  // A day that can't be read blanks the totals it belongs to instead of leaving them short.
  if (!clear) return { conversionRate: null, bump1Rate: null, bump2Rate: null, sales: null, aov: null, cash: null, affiliateRate, cac: null };
  const sales = sum.unlock;
  const cash = sum.unlock * PRICES.unlock + sum.bump1 * PRICES.bump1 + sum.bump2 * PRICES.bump2;
  return {
    conversionRate: safeDivide(counted, visitors || null),
    bump1Rate: safeDivide(sum.bump1, sales || null),
    bump2Rate: safeDivide(sum.bump2, sum.bump1 || null),
    sales,
    aov: safeDivide(cash, sales || null),
    cash,
    affiliateRate,
    cac: spend > 0 ? safeDivide(spend, sales || null) : null,
  };
}

/** The eight numbers, in the user's order and wording. `field` is the Scorecard column. */
export const FRONT_END_METRICS: { key: keyof FrontEndStats; field: string; format: StatFormat; sub: string }[] = [
  { key: "conversionRate", field: "Front End Conversion Rate (%)", format: "percent", sub: "AI Store Unlock sales ÷ visitors to ecom-mba.com/ai. Counting since Jan 2." },
  { key: "bump1Rate", field: "Order Bump #1 Take Rate", format: "percent", sub: "Front end buyers who also bought the Email Template Vault." },
  { key: "bump2Rate", field: "Order Bump #2 Take Rate", format: "percent", sub: "Buyers of the front end + bump #1 who also bought Ads A-Z." },
  { key: "sales", field: "Total Low Ticket Sales", format: "number", sub: "AI Store Unlock orders, from Cortana." },
  { key: "aov", field: "Front End AOV", format: "currency", sub: "Front end cash ÷ low ticket sales." },
  { key: "cash", field: "Front End Cash", format: "currency", sub: "Unlock + both order bumps, from Cortana." },
  { key: "affiliateRate", field: "Affiliate Upsell Take Rate", format: "percent", sub: "Front end buyers who then bought an affiliate offer." },
  { key: "cac", field: "Front End CAC", format: "currency", sub: "Ad spend ÷ low ticket sales." },
];

/** The same rows on the Weekly Scorecard. Today stays blank until it closes, like every other row there. */
export function frontEndScorecardGroup(data: FrontEndData, dayDates: string[], today = easternDateString()): ScorecardGroup {
  const scored = dayDates.filter((d) => d < today && d >= FRONT_END_FROM);
  const byDay = new Map(scored.map((d) => [d, frontEndStats(data, { start: d, end: d })]));
  const week = scored.length ? frontEndStats(data, { start: scored[0], end: scored[scored.length - 1] }) : null;
  return {
    emoji: "🛒",
    title: "Front End",
    rows: FRONT_END_METRICS.map((m) => ({
      key: `frontEnd.${m.key}`,
      label: m.field,
      format: m.format,
      goal: null,
      goalDirection: null,
      cash: m.key === "cash",
      days: dayDates.map((date) => ({ date, value: byDay.get(date)?.[m.key] ?? null, status: null })),
      week: { value: week?.[m.key] ?? null, status: null },
    })),
  };
}
