/**
 * Bronson's front end: the $20 AI Store Unlock on ecom-mba.com/ai and its two
 * order bumps (user, 2027-01-01). Orders and cash come from Whop, affiliate
 * upsells from the Affiliate PCN, visitors from the page's own counter, ad spend
 * from the daily form (Cortana fills days the form hasn't logged).
 *
 * Take rates follow the buyer: someone who bought the front end on a day counts
 * on that day, whenever they took the bump or the affiliate offer.
 */
import { normalizeEmail } from "./airtable/lead-source-lookup";
import type { WhopPayment } from "./bronson-whop";
import { easternDateString, isDateInRange, type ResolvedRange } from "./date-range";
import type { StatFormat } from "./format";
import { safeDivide } from "./metrics";
import type { ScorecardGroup } from "./weekly-scorecard";

export const FRONT_END = "prod_4slnc1gAIQBJb"; // AI Store Unlock, $20
export const BUMP_1 = "prod_Gy0gMHKMg1ccB"; // Email Template Vault, $29
export const BUMP_2 = "prod_p8iB7r8Q275YM"; // Ads A-Z, $49

/** First front end sale. Earlier ad spend went to other funnels, so it stays out of CAC. */
export const FRONT_END_FROM = "2026-12-31";
/** First full day the page counted its visitors. */
export const VISITORS_FROM = "2027-01-02";

type AffiliateSale = { date: string | null; leadEmail: string | null; leadPhone?: string | null };
export type FrontEndData = {
  payments: WhopPayment[];
  affiliate: AffiliateSale[];
  /** Unique visitors and ad spend per Eastern day. */
  visitors: Map<string, number>;
  spend: Map<string, number>;
};

export type FrontEndStats = {
  conversionRate: number | null;
  bump1Rate: number | null;
  bump2Rate: number | null;
  sales: number;
  aov: number | null;
  cash: number;
  affiliateRate: number | null;
  cac: number | null;
};

const phoneKey = (p: string | null | undefined) => {
  const digits = (p ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
};

export function frontEndStats(data: FrontEndData, range: ResolvedRange): FrontEndStats {
  const inRange = (d: string | null) => !!d && d >= FRONT_END_FROM && isDateInRange(d, range);
  const kept = data.payments.filter((p) => p.gross - p.refunded > 0);
  const buyersOf = (product: string) => new Set(kept.filter((p) => p.productId === product).map((p) => p.buyerId));
  const bump1 = buyersOf(BUMP_1);
  const bump2 = buyersOf(BUMP_2);

  const orders = kept.filter((p) => p.productId === FRONT_END && inRange(p.date));
  const buyers = new Map<string, WhopPayment>();
  for (const o of orders) {
    const first = buyers.get(o.buyerId);
    if (!first || o.date < first.date) buyers.set(o.buyerId, o);
  }
  const withBump1 = [...buyers.keys()].filter((id) => bump1.has(id));
  const withBoth = withBump1.filter((id) => bump2.has(id));

  const upsold = [...buyers.values()].filter((b) => {
    const email = normalizeEmail(b.email);
    const phone = phoneKey(b.phone);
    return data.affiliate.some(
      (a) =>
        !!a.date &&
        a.date >= b.date &&
        ((email !== null && normalizeEmail(a.leadEmail) === email) || (phone !== null && phoneKey(a.leadPhone) === phone)),
    );
  }).length;

  const cash =
    Math.round(
      kept
        .filter((p) => [FRONT_END, BUMP_1, BUMP_2].includes(p.productId) && inRange(p.date))
        .reduce((n, p) => n + p.gross - p.refunded, 0) * 100,
    ) / 100;
  const total = (m: Map<string, number>, from: string) =>
    [...m].reduce((n, [d, v]) => (d >= from && inRange(d) ? n + v : n), 0);
  // Only days with a visitor count, so sales from before it never inflate the rate.
  const counted = orders.filter((o) => o.date >= VISITORS_FROM && (data.visitors.get(o.date) ?? 0) > 0).length;
  const spend = total(data.spend, FRONT_END_FROM);

  return {
    conversionRate: safeDivide(counted, total(data.visitors, VISITORS_FROM) || null),
    bump1Rate: safeDivide(withBump1.length, buyers.size || null),
    bump2Rate: safeDivide(withBoth.length, withBump1.length || null),
    sales: orders.length,
    aov: safeDivide(cash, orders.length || null),
    cash,
    affiliateRate: safeDivide(upsold, buyers.size || null),
    cac: spend > 0 ? safeDivide(spend, orders.length || null) : null,
  };
}

/** The eight numbers, in the user's order and wording. `field` is the Scorecard column. */
export const FRONT_END_METRICS: { key: keyof FrontEndStats; field: string; format: StatFormat; sub: string }[] = [
  { key: "conversionRate", field: "Front End Conversion Rate (%)", format: "percent", sub: "AI Store Unlock sales ÷ visitors to ecom-mba.com/ai. Counting since Jan 2." },
  { key: "bump1Rate", field: "Order Bump #1 Take Rate", format: "percent", sub: "Front end buyers who also bought the Email Template Vault." },
  { key: "bump2Rate", field: "Order Bump #2 Take Rate", format: "percent", sub: "Buyers of the front end + bump #1 who also bought Ads A-Z." },
  { key: "sales", field: "Total Low Ticket Sales", format: "number", sub: "AI Store Unlock orders on Whop, refunds left out." },
  { key: "aov", field: "Front End AOV", format: "currency", sub: "Front end cash ÷ low ticket sales." },
  { key: "cash", field: "Front End Cash", format: "currency", sub: "Unlock + both order bumps, after refunds." },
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
