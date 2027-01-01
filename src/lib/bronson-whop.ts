/**
 * Bronson's add-on sales, read straight from Whop: the templates and SOPs sold
 * as their own products (tracked like order bumps) and Bronson AI's MRR.
 *
 * The cash also counts in Total Cash Collected, ROAS, the P&L and payouts:
 * `getMarketingDailyMetrics` puts it on each day's row (see bronson-whop-cash.ts).
 */
import { isDateInRange, toEasternDateOnly, type ResolvedRange } from "./date-range";
import { staleWhileRevalidate } from "./swr-cache";

const API = "https://api.whop.com/api/v1";

export const BRONSON_AI_PRODUCT = "prod_Mw48o6COEqWzq";

/** Everything that isn't a template or SOP. Any other product, new ones included, counts as one. */
const NOT_ADD_ONS = new Set([
  BRONSON_AI_PRODUCT,
  "prod_HqjRK5cXGuLAV", // Ecom MBA
  "prod_RgJ3EZ05og6B0", // Masterclass
  "prod_y2TBMMnTsQ5Mr", // Adventur LLC
  "prod_367Tbzw0kzw9t", // Free Course
  // Starter Kit = the webinar's $27 VIP upgrade. The form already logs it as VIP
  // (checked 2026-12-17: the same sales on the same days), so it must not count twice.
  "prod_fJLT3PMWAuiPm",
]);

export const isAddOn = (productId: string) => !NOT_ADD_ONS.has(productId);

/** Subscriptions that are still billing. A trial has paid nothing yet, so it is not MRR. */
const BILLING = new Set(["active", "past_due"]);

type Product = { id: string; title: string; archived: boolean };
export type WhopPayment = { id: string; productId: string; product: string; buyer: string | null; buyerId: string; email: string | null; phone: string | null; date: string; gross: number; refunded: number };
type Subscription = { monthly: number; status: string; cancelling: boolean; started: string | null; ended: string | null };
type WhopData = { products: Product[]; payments: WhopPayment[]; subscriptions: Subscription[] };

export type AddOnOrder = { id: string; product: string; buyer: string | null; date: string; amount: number; refunded: boolean };
export type AddOnProduct = { id: string; title: string; orders: number; cash: number };
export type BronsonWhopResponse = {
  configured: boolean;
  addOns: { orders: number; buyers: number; cash: number; refunds: number; avgOrder: number | null; products: AddOnProduct[]; list: AddOnOrder[] };
  /** mrr, active and cancelling are as of right now; the rest follow the date range. */
  ai: { mrr: number; active: number; cancelling: number; started: number; ended: number; cash: number };
};

export function whopConfigured(): boolean {
  return Boolean(process.env.BRONSON_WHOP_API_KEY && process.env.BRONSON_WHOP_BUSINESS_ID);
}

type Page = { data: Record<string, unknown>[]; page_info?: { has_next_page?: boolean; end_cursor?: string | null } };

async function listAll(resource: string, extra: Record<string, string> = {}): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  let after: string | null = null;
  do {
    const params = new URLSearchParams({ account_id: process.env.BRONSON_WHOP_BUSINESS_ID ?? "", first: "100", ...extra });
    if (after) params.set("after", after);
    const res = await fetch(`${API}/${resource}?${params}`, {
      headers: { Authorization: `Bearer ${process.env.BRONSON_WHOP_API_KEY}` },
      // Not "no-store": Next refuses that in the routes it pre-renders (pacing, webinar
      // report), which would silently drop this cash from them.
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Whop ${resource} request failed (${res.status})`);
    const page = (await res.json()) as Page;
    rows.push(...page.data);
    after = page.page_info?.has_next_page ? (page.page_info.end_cursor ?? null) : null;
  } while (after);
  return rows;
}

/** Whop sends money as a number on payments and as `{ amount: "97.00" }` on memberships. */
function money(value: unknown): number {
  const raw = value && typeof value === "object" ? (value as { amount?: unknown }).amount : value;
  const n = Number(raw ?? 0);
  return Number.isFinite(n) ? n : 0;
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** A paid Whop payment, or null when it never went through. */
export function toPayment(p: Record<string, unknown>): WhopPayment | null {
  const product = p.product as { id?: string; title?: string } | null;
  const date = toEasternDateOnly(str(p.paid_at) ?? str(p.created_at));
  if (p.status !== "paid" || !product?.id || !date) return null;
  const user = p.user as { id?: string; name?: string; username?: string; email?: string } | null;
  const gross = money(p.usd_total);
  // Whop's own automatic refunds leave refunded_amount at 0, so the status decides those.
  const full = p.auto_refunded === true || p.substatus === "auto_refunded" || p.substatus === "refunded";
  return {
    id: String(p.id),
    productId: product.id,
    product: product.title ?? "Untitled product",
    buyer: user?.name || user?.username || null,
    buyerId: user?.id ?? String(p.id),
    email: str(p.customer_email) ?? user?.email ?? null,
    phone: str(p.customer_phone),
    date,
    gross,
    refunded: full ? gross : Math.min(gross, money(p.refunded_amount)),
  };
}

/** What a subscription bills per 30 days, at the price that member actually pays. */
export function toSubscription(m: Record<string, unknown>): Subscription {
  const days = Number(m.billing_period_days) || 30;
  const status = String(m.status ?? "");
  const over = !BILLING.has(status) && status !== "trialing";
  return {
    monthly: (money(m.renewal_price) * 30) / days,
    status,
    cancelling: m.cancel_at_period_end === true,
    started: toEasternDateOnly(str(m.created_at)),
    ended: over ? toEasternDateOnly(str(m.canceled_at) ?? str(m.expires_at) ?? str(m.updated_at)) : null,
  };
}

async function readWhop(): Promise<WhopData> {
  const [products, payments, memberships] = await Promise.all([
    listAll("products"),
    listAll("payments"),
    listAll("memberships", { "product_ids[]": BRONSON_AI_PRODUCT }),
  ]);
  return {
    products: products.map((p) => ({ id: String(p.id), title: String(p.title ?? "Untitled product"), archived: p.visibility === "archived" })),
    payments: payments.map(toPayment).filter((p) => p !== null),
    subscriptions: memberships
      .filter((m) => m.product_id === BRONSON_AI_PRODUCT && m.status !== "drafted")
      .map(toSubscription),
  };
}

const sum = (ns: number[]) => Math.round(ns.reduce((a, b) => a + b, 0) * 100) / 100;

export function summarizeWhop(data: WhopData, range: ResolvedRange): Omit<BronsonWhopResponse, "configured"> {
  const inRange = data.payments.filter((p) => isDateInRange(p.date, range));
  const addOns = inRange.filter((p) => isAddOn(p.productId));
  const kept = addOns.filter((p) => p.gross - p.refunded > 0);

  // Every product on sale gets a row, sold or not. Archived ones show only if they sold.
  const rows = new Map<string, AddOnProduct>();
  for (const p of data.products) {
    if (isAddOn(p.id) && !p.archived) rows.set(p.id, { id: p.id, title: p.title, orders: 0, cash: 0 });
  }
  for (const p of kept) {
    const row = rows.get(p.productId) ?? { id: p.productId, title: p.product, orders: 0, cash: 0 };
    row.orders += 1;
    row.cash = sum([row.cash, p.gross - p.refunded]);
    rows.set(p.productId, row);
  }

  const cash = sum(kept.map((p) => p.gross - p.refunded));
  const billing = data.subscriptions.filter((s) => BILLING.has(s.status));
  return {
    addOns: {
      orders: kept.length,
      buyers: new Set(kept.map((p) => p.buyerId)).size,
      cash,
      refunds: addOns.filter((p) => p.refunded > 0).length,
      avgOrder: kept.length ? cash / kept.length : null,
      products: [...rows.values()].sort((a, b) => b.cash - a.cash || a.title.localeCompare(b.title)),
      list: addOns
        .map((p) => ({ id: p.id, product: p.product, buyer: p.buyer, date: p.date, amount: sum([p.gross - p.refunded]), refunded: p.refunded > 0 }))
        .sort((a, b) => b.date.localeCompare(a.date)),
    },
    ai: {
      mrr: sum(billing.map((s) => s.monthly)),
      active: billing.length,
      cancelling: billing.filter((s) => s.cancelling).length,
      started: data.subscriptions.filter((s) => isDateInRange(s.started, range)).length,
      ended: data.subscriptions.filter((s) => isDateInRange(s.ended, range)).length,
      cash: sum(inRange.filter((p) => p.productId === BRONSON_AI_PRODUCT).map((p) => p.gross - p.refunded)),
    },
  };
}

const whopData = () => staleWhileRevalidate("bronson-whop-v3", readWhop, 5 * 60, 24 * 60 * 60);

/** Every paid Whop payment; fails loudly, so a Whop outage never reads as zero sales. */
export async function getWhopPaymentsOrThrow(): Promise<WhopPayment[]> {
  if (!whopConfigured()) throw new Error("Whop isn't connected");
  return (await whopData()).payments;
}

/**
 * Every paid Whop payment, for the cash totals. If Whop can't be read at all
 * the rest of the dashboard still loads, without this cash, and it is logged.
 */
export async function getWhopPayments(): Promise<WhopPayment[]> {
  if (!whopConfigured()) return [];
  try {
    return (await whopData()).payments;
  } catch (e) {
    console.error("Whop cash left out of the totals:", e);
    return [];
  }
}

export async function getBronsonWhop(range: ResolvedRange): Promise<BronsonWhopResponse> {
  const configured = whopConfigured();
  const data = configured ? await whopData() : { products: [], payments: [], subscriptions: [] };
  return { configured, ...summarizeWhop(data, range) };
}

/** For the Integrations tab: proves the key works. */
export async function checkWhop(): Promise<number> {
  return (await listAll("products")).length;
}
