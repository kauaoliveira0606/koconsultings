/**
 * Affiliate Tracker (/agency/affiliates): every affiliate account we run, in one place.
 *
 * Sources
 *  - Affiliate Consulting portal (app.affiliateconsulting.com, Supabase behind
 *    api.affiliateconsulting.com): Base44, Wix, Shopify, and any brand it adds later.
 *    Read live from `impact_events` with the agency login (env AFFCON_EMAIL +
 *    AFFCON_PASSWORD), every account that login can see, all history. Cached 5 min.
 *  - Launch Partners portal (launchpartners.affiliates.express): GoHighLevel,
 *    one account each for Bronson and Aaron. Each webhook posts each conversion to
 *    /api/postback/launch-partners, which upserts Airtable "Launch Partners Events".
 *  - Affiliate Lab portal (affiliatelab.ai, a Base44 app): LLC (Doola + Northwest) and
 *    Wix Domain for Bronson, LLC for Aaron. Read live with each client's own login
 *    (env AFFLAB_BRONSON_EMAIL / _PASSWORD and AFFLAB_AARON_EMAIL / _PASSWORD).
 *
 * Rules (same as the portal and the Overview attribution section)
 *  - Cash = commission on purchases that are not reversed (APPROVED / LOCKED / PENDING).
 *  - Reversals are counted on their own, never inside purchases or cash.
 *  - Conversion = purchases ÷ signups (Affiliate Lab sales left out: it reports no signups).
 *  - Attribution = portal purchases ÷ closes in the team's Affiliate PCN log,
 *    never counting today (the portal is 1 to 8 hours behind).
 */

import { airtableListAll } from "./airtable/client";
import { BRONSON_BASE_ID, getBronsonAffiliatePcn } from "./airtable/tables";
import { getAaronAffiliatePcn } from "./airtable/tables-aaron";
import { attributionThrough } from "./attribution";

const AFFCON_API = "https://api.affiliateconsulting.com";
/** Public publishable key from the portal's own site bundle (not a secret). */
const AFFCON_KEY = "sb_publishable_V3ZSlCGLjPESCcM1Du8xKg_0lktWGuD";
const LAUNCH_PARTNERS_TABLE = "tblkzZpaRQSc3NYrA";
const CACHE_MS = 5 * 60 * 1000;

export type AccountKey = "ad-ventur" | "setterhq" | "ecom-mba" | "section-8-playbook" | string;

/** The clients we track (user 2026-12-16: only Bronson and Aaron; other accounts on the login are ignored). */
export const ACCOUNTS: { key: AccountKey; label: string; client: string | null; affconId: string | null; pcn: "bronson" | "aaron" | null }[] = [
  { key: "ad-ventur", label: "Ad-ventur", client: "Bronson", affconId: "7e6a9358-a3be-47d0-9706-f361dd1688eb", pcn: "bronson" },
  { key: "setterhq", label: "SetterHQ", client: "Aaron", affconId: "f1da3126-38b4-43dd-9b98-5f398729fa4c", pcn: "aaron" },
];
/** Launch Partners (GoHighLevel): Aaron's webhook rows have this Key prefix, every other row is Bronson's. */
export const LAUNCH_PARTNERS_AARON_PREFIX = "aaron:";

export type TrackerEvent = {
  id: string;
  date: string; // YYYY-MM-DD, the portal's own day
  account: AccountKey;
  brand: string; // normalized: base44, wix, gohighlevel, ...
  type: "purchase" | "signup" | "other";
  status: string;
  reversed: boolean;
  cash: number;
  billing: "monthly" | "yearly" | null;
  plan: string | null;
  source: "affiliateconsulting" | "launchpartners" | "affiliatelab";
};

/** A portal whose login was never added: shown on the page, but not a failed load. */
class NotConnectedError extends Error {}
class TokenExpiredError extends Error {}

export type SourceStatus = { source: string; ok: boolean; pending?: boolean; message: string; events: number };

// ---------- brands ----------
export function normalizeBrand(raw: string | null | undefined): string {
  const b = (raw ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!b) return "unknown";
  if (b.includes("base44")) return "base44";
  if (b.includes("wix")) return "wix";
  // Every LLC formation partner is one offer to us; the partner's name shows as the plan.
  if (b.includes("llc") || b.includes("doola") || b.includes("northwest") || b.includes("nwra")) return "llc";
  if (b.includes("highlevel") || b === "ghl" || b.includes("gohighlevel")) return "gohighlevel";
  return b;
}
export const BRAND_LABELS: Record<string, string> = { base44: "Base44", wix: "Wix", gohighlevel: "GoHighLevel", shopify: "Shopify", llc: "LLC" };
export const brandLabel = (b: string) => BRAND_LABELS[b] ?? b.charAt(0).toUpperCase() + b.slice(1);

const isReversedStatus = (s: string) => /revers|refund|cancel|declin|reject|chargeback|void/i.test(s);

// ---------- Affiliate Consulting ----------
let affconToken: { token: string; exp: number } | null = null;

/**
 * Access token for the portal. Normal path: the n8n workflow "Agency · Affiliate Tracker
 * token broker" (vGF1Ut8WSSa51ITg) signs in with the login saved in n8n and returns a
 * 1-hour token, so the password never has to live on Vercel (env AFFCON_TOKEN_BROKER_URL +
 * AFFCON_TOKEN_BROKER_KEY). AFFCON_EMAIL + AFFCON_PASSWORD, if ever set, are used instead.
 * Cached per server instance until 2 minutes before it expires (~1 n8n execution an hour at most per instance).
 */
async function affconLogin(): Promise<string> {
  if (affconToken && affconToken.exp > Date.now() + 120_000) return affconToken.token;
  const email = process.env.AFFCON_EMAIL;
  const password = process.env.AFFCON_PASSWORD;
  const brokerUrl = process.env.AFFCON_TOKEN_BROKER_URL;
  const brokerKey = process.env.AFFCON_TOKEN_BROKER_KEY;
  let res: Response;
  if (email && password) {
    res = await fetch(`${AFFCON_API}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: AFFCON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    });
  } else if (brokerUrl && brokerKey) {
    res = await fetch(brokerUrl, { method: "POST", headers: { "x-tracker-key": brokerKey }, cache: "no-store" });
  } else {
    throw new Error("Affiliate Consulting login is not set up (AFFCON_TOKEN_BROKER_URL / AFFCON_TOKEN_BROKER_KEY missing on Vercel).");
  }
  if (!res.ok) throw new Error(`Affiliate Consulting login failed (${res.status}).`);
  const j = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!j.access_token) throw new Error("Affiliate Consulting login returned no token.");
  affconToken = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return j.access_token;
}

type AffconRow = {
  action_id: string;
  affiliate_id: string;
  brand: string | null;
  event_type: string | null;
  status: string | null;
  commission_amount: number | null;
  billing_period: string | null;
  plan: string | null;
  affiliate_local_date: string | null;
};
type AffconAffiliate = { id: string; name: string; slug: string };

async function affconFetch<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${AFFCON_API}${path}`, {
    headers: { apikey: AFFCON_KEY, Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Affiliate Consulting ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

async function loadAffcon(): Promise<{ events: TrackerEvent[]; extraAccounts: { key: string; label: string }[] }> {
  const token = await affconLogin();
  const affiliates = await affconFetch<AffconAffiliate[]>("/rest/v1/affiliates?select=id,name,slug", token);
  const keyById = new Map<string, string>();
  const extraAccounts: { key: string; label: string }[] = [];
  for (const a of affiliates) {
    const known = ACCOUNTS.find((x) => x.affconId === a.id);
    keyById.set(a.id, known?.key ?? a.slug);

  }
  const ids = affiliates.filter((a) => ACCOUNTS.some((x) => x.affconId === a.id)).map((a) => a.id).join(",");
  if (!ids) return { events: [], extraAccounts: [] };
  const select = "action_id,affiliate_id,brand,event_type,status,commission_amount,billing_period,plan,affiliate_local_date";
  const rows: AffconRow[] = [];
  for (let offset = 0; offset < 200_000; offset += 1000) {
    const page = await affconFetch<AffconRow[]>(
      `/rest/v1/impact_events?select=${select}&affiliate_id=in.(${ids})&disqualified_at=is.null&order=affiliate_local_date.asc,action_id.asc&limit=1000&offset=${offset}`,
      token
    );
    rows.push(...page);
    if (page.length < 1000) break;
  }
  const events = rows
    .filter((r) => r.affiliate_local_date)
    .map((r): TrackerEvent => {
      const status = (r.status ?? "").toUpperCase();
      const et = (r.event_type ?? "").toLowerCase();
      const bp = (r.billing_period ?? "").toLowerCase();
      return {
        id: `${r.action_id}::${et}`,
        date: r.affiliate_local_date!.slice(0, 10),
        account: keyById.get(r.affiliate_id) ?? r.affiliate_id,
        brand: normalizeBrand(r.brand),
        type: et.includes("purchase") ? "purchase" : et.includes("sign") ? "signup" : "other",
        status,
        reversed: isReversedStatus(status),
        cash: Number(r.commission_amount) || 0,
        billing: bp.startsWith("month") ? "monthly" : bp.startsWith("year") || bp.startsWith("annual") ? "yearly" : null,
        plan: r.plan,
        source: "affiliateconsulting",
      };
    });
  return { events, extraAccounts };
}

// ---------- Launch Partners (webhook -> Airtable) ----------
async function loadLaunchPartners(): Promise<TrackerEvent[]> {
  const records = await airtableListAll<Record<string, unknown>>(BRONSON_BASE_ID, LAUNCH_PARTNERS_TABLE, {}, 120);
  return records
    .map((r) => r.fields)
    .filter((f) => f.Date)
    .map((f): TrackerEvent => {
      const status = String(f.Status ?? "").toUpperCase();
      const ev = String(f.Event ?? "").toLowerCase();
      const bp = String(f["Billing Period"] ?? "").toLowerCase();
      return {
        id: String(f.Key),
        date: String(f.Date).slice(0, 10),
        account: String(f.Key ?? "").startsWith(LAUNCH_PARTNERS_AARON_PREFIX) ? "setterhq" : "ad-ventur",
        brand: normalizeBrand((f.Brand as string) || "gohighlevel"),
        type: /purchase|sale|order|paid|subscri/.test(ev) ? "purchase" : /sign|lead|trial|regist/.test(ev) ? "signup" : "other",
        status,
        reversed: isReversedStatus(status) || /revers|refund/.test(ev),
        cash: Number(f.Commission) || 0,
        billing: bp.startsWith("month") ? "monthly" : bp.startsWith("year") || bp.startsWith("annual") ? "yearly" : null,
        plan: (f.Plan as string) || null,
        source: "launchpartners",
      };
    });
}

// ---------- Affiliate Lab ----------
const AFFLAB_APP = "https://affiliatelab.ai/api/apps/6a32a83ccb840b2e503f4748";
const AFFLAB_FROM = "2026-01-01";
const AFFLAB_LOGINS: { account: AccountKey; client: string; offers: string; env: string }[] = [
  { account: "ad-ventur", client: "Bronson", offers: "LLC, Wix Domain", env: "AFFLAB_BRONSON" },
  { account: "setterhq", client: "Aaron", offers: "LLC", env: "AFFLAB_AARON" },
];
const AFFLAB_PLANS: Record<string, string> = { doola: "Doola", northwest: "Northwest", wix: "Domain" };

type AfflabRow = {
  id: string;
  program: string | null;
  program_label?: string | null;
  action_date?: string | null; // getSubDashboard
  sale_date?: string | null; // getPartnerSales
  status: string | null;
  earning: number | null;
};

async function afflabPost<T>(path: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(`${AFFLAB_APP}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (res.status === 401 || res.status === 403) throw new TokenExpiredError("Portal token expired — grab a fresh one from the dashboard.");
  if (!res.ok) throw new Error(`Affiliate Lab ${path.split("/").pop()} failed (${res.status}).`);
  return res.json() as Promise<T>;
}

/** The portal reports in Pacific time; plain dates are already its own day. */
function pacificDay(raw: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Our own sales only: overrides on partners we referred are left out. */
async function loadAffiliateLab(login: (typeof AFFLAB_LOGINS)[number]): Promise<TrackerEvent[]> {
  // Google-SSO accounts have no password, so a 90-day portal token (grabbed from a logged-in
  // dashboard) is the normal way in; email + password is the fallback where one exists.
  let token = process.env[`${login.env}_TOKEN`];
  if (!token) {
    // Token store (n8n webhook "Agency · Affiliate Lab token store"): the dashboard token is
    // pushed in from a logged-in browser, so no password or Vercel redeploy is needed to rotate it.
    const brokerUrl = process.env.AFFLAB_TOKEN_BROKER_URL;
    const brokerKey = process.env.AFFLAB_TOKEN_BROKER_KEY;
    if (brokerUrl && brokerKey) {
      const r = await fetch(`${brokerUrl}?client=${encodeURIComponent(login.env)}`, { headers: { "x-tracker-key": brokerKey }, cache: "no-store" });
      if (r.ok) token = ((await r.json()) as { token?: string }).token ?? undefined;
    }
  }
  if (!token) {
    const email = process.env[`${login.env}_EMAIL`];
    const password = process.env[`${login.env}_PASSWORD`];
    if (!email || !password) throw new NotConnectedError("Not connected yet: the portal token still has to be added.");
    token = (await afflabPost<{ access_token?: string }>("/auth/login", { email, password })).access_token;
    if (!token) throw new Error("Affiliate Lab login returned no token.");
  }

  const range = { start_date: AFFLAB_FROM, end_date: pacificDay(new Date().toISOString()) };
  const loadPartnerSales = async () => {
    const items: AfflabRow[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 200; page++) {
      const r: { items?: AfflabRow[]; has_more?: boolean; next_cursor?: string | null } = await afflabPost(
        "/functions/getPartnerSales",
        { ...range, preview: false, ...(cursor ? { cursor } : {}) },
        token
      );
      items.push(...(r.items ?? []));
      if (!r.has_more || !r.next_cursor) break;
      cursor = r.next_cursor;
    }
    return items;
  };
  // The portal itself adds these two lists together: network conversions + per-sale partners.
  const [dash, partnerSales] = await Promise.all([
    afflabPost<{ conversions?: AfflabRow[] }>("/functions/getSubDashboard", range, token),
    loadPartnerSales(),
  ]);
  const toEvent = (r: AfflabRow, prefix: string, rawDate: string): TrackerEvent => {
    const status = (r.status ?? "").toUpperCase();
    return {
      id: `afflab-${prefix}-${r.id}`,
      date: pacificDay(rawDate),
      account: login.account,
      brand: normalizeBrand(r.program),
      type: "purchase",
      status,
      reversed: isReversedStatus(status),
      cash: Number(r.earning) || 0,
      billing: null,
      plan: AFFLAB_PLANS[(r.program ?? "").toLowerCase()] ?? r.program_label ?? null,
      source: "affiliatelab",
    };
  };
  return [
    ...(dash.conversions ?? []).flatMap((r) => (r.action_date ? [toEvent(r, "c", r.action_date)] : [])),
    ...partnerSales.flatMap((r) => (r.sale_date ? [toEvent(r, "p", r.sale_date)] : [])),
  ];
}

// ---------- PCN closes (attribution denominator) ----------
type Close = { date: string; account: AccountKey; brand: string };
async function loadCloses(): Promise<Close[]> {
  const [bronson, aaron] = await Promise.all([getBronsonAffiliatePcn().catch(() => []), getAaronAffiliatePcn().catch(() => [])]);
  const out: Close[] = [];
  for (const r of bronson) {
    if (!r.date || /constant/i.test(r.software ?? "")) continue;
    out.push({ date: r.date, account: "ad-ventur", brand: normalizeBrand(r.software) });
  }
  for (const r of aaron) {
    if (!r.date) continue;
    out.push({ date: r.date, account: "setterhq", brand: normalizeBrand(r.brand) });
  }
  return out;
}

// ---------- cached load ----------
type Loaded = { events: TrackerEvent[]; closes: Close[]; sources: SourceStatus[]; accounts: { key: string; label: string; client: string | null; hasPcn: boolean }[]; fetchedAt: string };
let cache: { at: number; data: Loaded } | null = null;
let inflight: Promise<Loaded> | null = null;

async function loadAll(): Promise<Loaded> {
  const sources: SourceStatus[] = [];
  const [affcon, lp, closes, ...lab] = await Promise.all([
    loadAffcon().then(
      (v) => (sources.push({ source: "Affiliate Consulting (Base44, Wix, Shopify)", ok: true, message: "Live", events: v.events.length }), v),
      (e: Error) => (sources.push({ source: "Affiliate Consulting (Base44, Wix, Shopify)", ok: false, message: e.message, events: 0 }), { events: [], extraAccounts: [] })
    ),
    loadLaunchPartners().then(
      (v) => (sources.push({ source: "Launch Partners (GoHighLevel)", ok: true, message: v.length ? "Webhook" : "Webhook, no conversions yet", events: v.length }), v),
      (e: Error) => (sources.push({ source: "Launch Partners (GoHighLevel)", ok: false, message: e.message, events: 0 }), [] as TrackerEvent[])
    ),
    loadCloses(),
    ...AFFLAB_LOGINS.map((l) => {
      const source = `Affiliate Lab, ${l.client} (${l.offers})`;
      return loadAffiliateLab(l).then(
        (v) => (sources.push({ source, ok: true, message: "Live", events: v.length }), v),
        (e: Error) => (sources.push({ source, ok: false, pending: e instanceof NotConnectedError || e instanceof TokenExpiredError, message: e.message, events: 0 }), [] as TrackerEvent[])
      );
    }),
  ]);
  const accounts = [
    ...ACCOUNTS.map((a) => ({ key: a.key, label: a.label, client: a.client, hasPcn: !!a.pcn })),
    ...affcon.extraAccounts.map((a) => ({ ...a, client: null, hasPcn: false })),
  ];
  // Monthly vs yearly only matters for Base44 (user 2026-12-26).
  const events = [...affcon.events, ...lp, ...lab.flat()].map((e) => (e.brand === "base44" ? e : { ...e, billing: null }));
  return { events, closes, sources, accounts, fetchedAt: new Date().toISOString() };
}

export async function loadTracker(force = false): Promise<Loaded> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  if (!inflight) {
    inflight = loadAll()
      .then((data) => {
        // Don't keep a failed load for 5 minutes.
        if (data.sources.every((s) => s.ok || s.pending)) cache = { at: Date.now(), data };
        return data;
      })
      .finally(() => (inflight = null));
  }
  return inflight;
}

// ---------- metrics ----------
export type Metrics = {
  signups: number;
  purchases: number;
  cash: number;
  conversion: number | null;
  monthly: { purchases: number; cash: number };
  yearly: { purchases: number; cash: number };
  reversals: { count: number; cash: number };
  attribution: { portalPurchases: number; closes: number; rate: number | null; hasPcn: boolean; through: string };
};

function emptyMetrics(): Metrics {
  return {
    signups: 0,
    purchases: 0,
    cash: 0,
    conversion: null,
    monthly: { purchases: 0, cash: 0 },
    yearly: { purchases: 0, cash: 0 },
    reversals: { count: 0, cash: 0 },
    attribution: { portalPurchases: 0, closes: 0, rate: null, hasPcn: false, through: "" },
  };
}

function computeMetrics(events: TrackerEvent[], closes: Close[], hasPcn: boolean, start: string | null, end: string | null): Metrics {
  const m = emptyMetrics();
  let withSignup = 0; // Affiliate Lab reports sales only, so its sales stay out of signup → purchase
  for (const e of events) {
    if (e.type === "signup") m.signups++;
    if (e.type !== "purchase") continue;
    if (e.reversed) {
      m.reversals.count++;
      m.reversals.cash += e.cash;
      continue;
    }
    m.purchases++;
    m.cash += e.cash;
    if (e.source !== "affiliatelab") withSignup++;
    if (e.billing === "monthly") {
      m.monthly.purchases++;
      m.monthly.cash += e.cash;
    }
    if (e.billing === "yearly") {
      m.yearly.purchases++;
      m.yearly.cash += e.cash;
    }
  }
  m.conversion = m.signups ? withSignup / m.signups : null;

  // Attribution: never today; both sides cut at yesterday.
  const through = attributionThrough();
  const attEnd = end && end < through ? end : through;
  const inAtt = (d: string) => (!start || d >= start) && d <= attEnd;
  const portalPurchases = events.filter((e) => e.type === "purchase" && !e.reversed && inAtt(e.date)).length;
  const closeCount = closes.filter((c) => inAtt(c.date)).length;
  m.attribution = {
    portalPurchases,
    closes: closeCount,
    rate: hasPcn && closeCount ? portalPurchases / closeCount : null,
    hasPcn,
    through: attEnd,
  };
  return m;
}

export type TrackerResponse = {
  range: { start: string | null; end: string | null };
  account: string;
  brand: string;
  accounts: Loaded["accounts"];
  brands: string[];
  totals: Metrics;
  byAccount: ({ key: string; label: string; client: string | null } & Metrics)[];
  byBrand: ({ brand: string; label: string } & Metrics)[];
  series: { date: string; cash: number; purchases: number; signups: number; byAccount: Record<string, number> }[];
  seriesUnit: "day" | "month";
  recent: (TrackerEvent & { accountLabel: string; brandLabel: string })[];
  sources: SourceStatus[];
  fetchedAt: string;
};

export function buildTracker(data: Loaded, opts: { start: string | null; end: string | null; account: string; brand: string }): TrackerResponse {
  const { start, end, account, brand } = opts;
  const inRange = (d: string) => (!start || d >= start) && (!end || d <= end);
  const accountOk = (a: string) => account === "all" || a === account;
  const brandOk = (b: string) => brand === "all" || b === brand;
  const pcnAccounts = new Set(data.accounts.filter((a) => a.hasPcn).map((a) => a.key));

  const scoped = data.events.filter((e) => inRange(e.date) && accountOk(e.account) && brandOk(e.brand));
  // Attribution only compares accounts that have a close log, so "All accounts" isn't diluted by ones without.
  const closesFor = (acct: string, br: string) =>
    data.closes.filter((c) => (acct === "all" || c.account === acct) && (br === "all" || c.brand === br));
  const attEvents = (evts: TrackerEvent[]) => evts.filter((e) => pcnAccounts.has(e.account));

  const metricsFor = (evts: TrackerEvent[], acct: string, br: string): Metrics => {
    const hasPcn = acct === "all" ? pcnAccounts.size > 0 : pcnAccounts.has(acct);
    const base = computeMetrics(evts, closesFor(acct, br), hasPcn, start, end);
    if (acct === "all") {
      // Recompute the numerator over PCN accounts only.
      const att = computeMetrics(attEvents(evts), closesFor("all", br), hasPcn, start, end).attribution;
      base.attribution = att;
    }
    return base;
  };

  const totals = metricsFor(scoped, account, brand);

  const byAccount = data.accounts
    .filter((a) => accountOk(a.key))
    .map((a) => ({ key: a.key, label: a.label, client: a.client, ...metricsFor(scoped.filter((e) => e.account === a.key), a.key, brand) }));

  const order = ["base44", "wix", "gohighlevel", "shopify", "llc"];
  const brandsAll = [...new Set(data.events.map((e) => e.brand).concat(order))].filter((b) => b !== "unknown");
  brandsAll.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
  const byBrand = brandsAll
    .filter(brandOk)
    .map((b) => ({ brand: b, label: brandLabel(b), ...metricsFor(scoped.filter((e) => e.brand === b), account, b) }));

  // Daily series (monthly once the range is longer than ~4 months).
  const dates = scoped.map((e) => e.date).sort();
  const sStart = start ?? dates[0] ?? null;
  const sEnd = end ?? dates[dates.length - 1] ?? null;
  let series: TrackerResponse["series"] = [];
  let seriesUnit: "day" | "month" = "day";
  if (sStart && sEnd) {
    const days = Math.round((Date.parse(sEnd) - Date.parse(sStart)) / 86400000) + 1;
    seriesUnit = days > 124 ? "month" : "day";
    const keyOf = (d: string) => (seriesUnit === "month" ? d.slice(0, 7) : d);
    const buckets = new Map<string, { cash: number; purchases: number; signups: number; byAccount: Record<string, number> }>();
    const cur = new Date(sStart + "T12:00:00Z");
    const last = new Date(sEnd + "T12:00:00Z");
    while (cur <= last) {
      buckets.set(keyOf(cur.toISOString().slice(0, 10)), { cash: 0, purchases: 0, signups: 0, byAccount: {} });
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    for (const e of scoped) {
      const b = buckets.get(keyOf(e.date));
      if (!b) continue;
      if (e.type === "signup") b.signups++;
      if (e.type === "purchase" && !e.reversed) {
        b.purchases++;
        b.cash += e.cash;
        b.byAccount[e.account] = (b.byAccount[e.account] ?? 0) + e.cash;
      }
    }
    series = [...buckets.entries()].map(([date, v]) => ({ date, ...v }));
  }

  const label = new Map(data.accounts.map((a) => [a.key, a.client ?? a.label]));
  const recent = scoped
    .filter((e) => e.type === "purchase")
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 200)
    .map((e) => ({ ...e, accountLabel: label.get(e.account) ?? e.account, brandLabel: brandLabel(e.brand) }));

  return {
    range: { start, end },
    account,
    brand,
    accounts: data.accounts,
    brands: brandsAll,
    totals,
    byAccount,
    byBrand,
    series,
    seriesUnit,
    recent,
    sources: data.sources,
    fetchedAt: data.fetchedAt,
  };
}
