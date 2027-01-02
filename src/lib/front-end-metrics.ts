/**
 * Bronson's front end: the $20 AI Store Unlock on ecom-mba.com/ai and its two order
 * bumps. Only Cortana and Airtable feed it, never Whop (user, 2027-01-01): orders, cash,
 * buyers and ad spend from Cortana, affiliate upsells from the Affiliate PCN, visitors
 * and checkouts from the page's own counter in Airtable, calls from Bookings, high ticket
 * clients from the Post Call Note.
 */
import { normalizeEmail } from "./airtable/lead-source-lookup";
import { addDaysToDateString, easternDateString, isDateInRange, type ResolvedRange } from "./date-range";
import type { StatFormat } from "./format";
import { FRONT_END_GOALS, type MaxGoal, type MinGoal } from "./goals";
import { safeDivide } from "./metrics";
import { cellStatus, type ScorecardGroup } from "./weekly-scorecard";

/** AI Store Unlock, Email Template Vault, Ads A-Z. Cortana gives a day's payment count and cash, and the prices tell them apart. */
export const PRICES = { unlock: 20, bump1: 29, bump2: 49 };

/** First front end sale. Earlier ad spend went to other funnels, so it stays out of CAC. */
export const FRONT_END_FROM = "2026-12-31";
/** First full day the page counted its visitors and checkouts. */
export const VISITORS_FROM = "2027-01-02";

type Person = { date: string | null; email: string | null; phone?: string | null };
export type FrontEndData = {
  /** Cortana per day: payments under its `high_ticket` event, their cash, and ad spend. */
  days: Map<string, { orders: number; cash: number; spend: number; /** Known product by product (Aaron), so nothing has to be worked out. */ mix?: Orders }>;
  /** AI Store Unlock buyers in Cortana. */
  buyers: Person[];
  /** Affiliate PCN rows. */
  affiliate: Person[];
  /** High ticket closes from the Post Call Note. Cortana files them under the same event, so they are taken out. */
  closes: { date: string; amounts: number[] }[];
  /** High ticket clients: closed Post Call Notes. */
  clients: Person[];
  /** High ticket calls booked and not canceled, by the day they were booked. */
  bookings: Person[];
  /** Unique visitors per Eastern day. */
  visitors: Map<string, number>;
  /** Unique people who opened the checkout, per Eastern day. */
  checkouts: Map<string, number>;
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
  checkoutRate: number | null;
  netCpa: number | null;
  bookRate: number | null;
  ascensionRate: number | null;
  netHighTicketCpa: number | null;
};

const phoneKey = (p: string | null | undefined) => {
  const digits = (p ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
};

export type Orders = { unlock: number; bump1: number; bump2: number };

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
  const seen = { visitors: 0, checkouts: 0 };
  const sold = { visitors: 0, checkouts: 0 };
  let clear = true;
  for (const [date, d] of data.days) {
    if (!inRange(date)) continue;
    spend += d.spend;
    // A close can reach Cortana the day before or after the note's date.
    const near = data.closes.filter((c) => c.date >= addDaysToDateString(date, -1) && c.date <= addDaysToDateString(date, 1)).map((c) => c.amounts);
    const o = d.mix ?? dayOrders(d.orders, d.cash, near, buyers.filter((b) => b.date === date).length);
    if (!o) {
      clear = false;
      continue;
    }
    for (const k of ["unlock", "bump1", "bump2"] as const) sum[k] += o[k];
    // Only days with a count, so sales from before it never inflate the rate.
    for (const k of ["visitors", "checkouts"] as const) {
      const n = date >= VISITORS_FROM ? (data[k].get(date) ?? 0) : 0;
      seen[k] += n;
      if (n) sold[k] += o.unlock;
    }
  }

  /** Buyers who show up in another list on or after the day they bought. */
  const went = (list: Person[]) =>
    buyers.filter((b) => {
      const email = normalizeEmail(b.email);
      const phone = phoneKey(b.phone);
      return list.some(
        (a) => !!a.date && a.date >= b.date! && ((email !== null && normalizeEmail(a.email) === email) || (phone !== null && phoneKey(a.phone) === phone)),
      );
    }).length;
  const clients = went(data.clients);
  const people = {
    affiliateRate: safeDivide(went(data.affiliate), buyers.length || null),
    bookRate: safeDivide(went(data.bookings), buyers.length || null),
    ascensionRate: safeDivide(clients, buyers.length || null),
  };

  // A day that can't be read blanks the totals it belongs to instead of leaving them short.
  if (!clear) return { ...people, conversionRate: null, bump1Rate: null, bump2Rate: null, sales: null, aov: null, cash: null, cac: null, checkoutRate: null, netCpa: null, netHighTicketCpa: null };
  const sales = sum.unlock;
  const cash = sum.unlock * PRICES.unlock + sum.bump1 * PRICES.bump1 + sum.bump2 * PRICES.bump2;
  const aov = safeDivide(cash, sales || null);
  const cac = spend > 0 ? safeDivide(spend, sales || null) : null;
  return {
    ...people,
    conversionRate: safeDivide(sold.visitors, seen.visitors || null),
    checkoutRate: safeDivide(sold.checkouts, seen.checkouts || null),
    bump1Rate: safeDivide(sum.bump1, sales || null),
    bump2Rate: safeDivide(sum.bump2, sum.bump1 || null),
    sales,
    aov,
    cash,
    cac,
    netCpa: cac === null || aov === null ? null : cac - aov,
    netHighTicketCpa: spend > 0 ? safeDivide(spend - cash, clients || null) : null,
  };
}

/** The user's eight numbers in their order and wording, then the five added 2027-01-01. `field` is the Scorecard column. */
export const FRONT_END_METRICS: { key: keyof FrontEndStats; field: string; format: StatFormat; sub: string }[] = [
  { key: "conversionRate", field: "Front End Conversion Rate (%)", format: "percent", sub: "AI Store Unlock sales ÷ visitors to ecom-mba.com/ai. Counting since Jan 2." },
  { key: "bump1Rate", field: "Order Bump #1 Take Rate", format: "percent", sub: "Front end buyers who also bought the Email Template Vault." },
  { key: "bump2Rate", field: "Order Bump #2 Take Rate", format: "percent", sub: "Buyers of the front end + bump #1 who also bought Ads A-Z." },
  { key: "sales", field: "Total Low Ticket Sales", format: "number", sub: "AI Store Unlock orders, from Cortana." },
  { key: "aov", field: "Front End AOV", format: "currency", sub: "Front end cash ÷ low ticket sales." },
  { key: "cash", field: "Front End Cash", format: "currency", sub: "Unlock + both order bumps, from Cortana." },
  { key: "affiliateRate", field: "Affiliate Upsell Take Rate", format: "percent", sub: "Front end buyers who then bought an affiliate offer." },
  { key: "cac", field: "Front End CAC", format: "currency", sub: "Ad spend ÷ low ticket sales." },
  { key: "checkoutRate", field: "Checkout Conversion Rate", format: "percent", sub: "AI Store Unlock sales ÷ people who opened the checkout. Counting since Jan 2." },
  { key: "netCpa", field: "Net CPA", format: "currency", sub: "Front End CAC − Front End AOV. Below zero means each buyer pays back the ads." },
  { key: "bookRate", field: "Buyers Who Book a Call", format: "percent", sub: "Front end buyers who then booked a high ticket call." },
  { key: "ascensionRate", field: "Ascension Rate", format: "percent", sub: "Front end buyers who then bought high ticket." },
  { key: "netHighTicketCpa", field: "Net High Ticket CPA", format: "currency", sub: "(Ad spend − front end cash) ÷ high ticket clients from the front end. Blank until the first one." },
];

/** Aaron's wording: the quiz on remotesaleshq.io/remote, its Playbook and its two upsells. */
const AARON_SUBS: Partial<Record<keyof FrontEndStats, string>> = {
  conversionRate: "Playbook sales ÷ visitors to remotesaleshq.io/remote. Counting since Jan 2.",
  bump1Rate: "Playbook buyers who also bought The Read-It-Off-Your-Screen Scripts.",
  bump2Rate: "Buyers of the Playbook + upsell #1 who also bought The Objection Crusher.",
  sales: "The Remote Sales Playbook orders, from Whop.",
  cash: "Playbook + both upsells, from Whop.",
  cac: "All ad spend on the daily form ÷ low ticket sales.",
  checkoutRate: "Playbook sales ÷ people who opened the checkout. Counting since Jan 2.",
};
export const AARON_FRONT_END_METRICS = FRONT_END_METRICS.map((m) => ({ ...m, field: m.field.replace("Order Bump", "Upsell"), sub: AARON_SUBS[m.key] ?? m.sub }));

type Note = { date: string | null; cashCollected: number | null; totalRevenue: number | null };
/** High ticket closes, to take out of Cortana's `high_ticket` event. */
export const closesFrom = (notes: Note[]): FrontEndData["closes"] =>
  notes.flatMap((n) => {
    const amounts = [...new Set([n.cashCollected, n.totalRevenue].filter((a): a is number => !!a && a > 0))];
    return n.date && amounts.length ? [{ date: n.date, amounts }] : [];
  });

/** Low ticket cash per day, straight from Cortana. A day that can't be read is left out. */
export function frontEndCashByDay(cortana: { days: [string, { sources: { orders: number; orderCash: number }[] }][]; buyers: Person[] }, notes: Note[]): Map<string, number> {
  const closes = closesFrom(notes);
  const out = new Map<string, number>();
  for (const [date, { sources }] of cortana.days) {
    const day = { orders: sources.reduce((n, s) => n + s.orders, 0), cash: sources.reduce((n, s) => n + s.orderCash, 0), spend: 0 };
    const none = new Map<string, number>();
    const { cash } = frontEndStats({ days: new Map([[date, day]]), buyers: cortana.buyers, closes, affiliate: [], clients: [], bookings: [], visitors: none, checkouts: none }, { start: date, end: date });
    if (cash !== null) out.set(date, cash);
  }
  return out;
}

/** A metric's target line, its red line and which way is good. */
export function frontEndGoal(key: keyof FrontEndStats): { goal: number; direction: "higher" | "lower"; redAt: number | null } | null {
  const g = (FRONT_END_GOALS as Partial<Record<keyof FrontEndStats, MinGoal | MaxGoal>>)[key];
  if (!g) return null;
  return "max" in g ? { goal: g.max, direction: "lower", redAt: g.redAbove ?? null } : { goal: g.min, direction: "higher", redAt: g.redBelow ?? null };
}

/** The same rows on the Weekly Scorecard. Today stays blank until it closes, like every other row there. */
export function frontEndScorecardGroup(data: FrontEndData, dayDates: string[], today = easternDateString(), metrics = FRONT_END_METRICS): ScorecardGroup {
  const scored = dayDates.filter((d) => d < today && d >= FRONT_END_FROM);
  const byDay = new Map(scored.map((d) => [d, frontEndStats(data, { start: d, end: d })]));
  const week = scored.length ? frontEndStats(data, { start: scored[0], end: scored[scored.length - 1] }) : null;
  return {
    emoji: "🛒",
    title: "Front End",
    rows: metrics.map((m) => {
      const g = frontEndGoal(m.key);
      const cell = (value: number | null) => ({ value, status: cellStatus(value, g?.goal ?? null, g?.direction ?? null, g?.redAt ?? null) });
      return {
      key: `frontEnd.${m.key}`,
      label: m.field,
      format: m.format,
      goal: g?.goal ?? null,
      goalDirection: g?.direction ?? null,
      redAt: g?.redAt ?? null,
      cash: m.key === "cash",
      days: dayDates.map((date) => ({ date, ...cell(byDay.get(date)?.[m.key] ?? null) })),
      week: cell(week?.[m.key] ?? null),
      };
    }),
  };
}
