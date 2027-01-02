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
 *  - Per-software Scorecard (Airtable): offers with no live affiliate feed — LLC, and
 *    Business Banking once it starts — are read from each client's manually-logged
 *    "<Software> – Signups" / "<Software> – Total Cash" fields on the Scorecard.
 *
 * Rules (same as the portal and the Overview attribution section)
 *  - Cash = commission on purchases that are not reversed (APPROVED / LOCKED / PENDING).
 *  - Reversals are counted on their own, never inside purchases or cash.
 *  - Conversion = purchases ÷ signups (Affiliate Lab sales left out: it reports no signups).
 *  - Attribution = portal purchases ÷ closes in the team's Affiliate PCN log,
 *    never counting today (the portal is 1 to 8 hours behind). Shopify deals count
 *    4 days after they were logged, once the free trial has turned into a sale.
 */

import { airtableListAll } from "./airtable/client";
import { BRONSON_BASE_ID, getBronsonAffiliatePcn } from "./airtable/tables";
import { getAaronAffiliatePcn } from "./airtable/tables-aaron";
import { attributionThrough, attributionWaitDays } from "./attribution";
import { addDaysToDateString } from "./date-range";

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
  /** The rep's Shared ID, when the link carried one. */
  sharedId?: string | null;
  source: "affiliateconsulting" | "launchpartners" | "scorecard";
};

/** A portal whose login was never added: shown on the page, but not a failed load. */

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
export const BRAND_LABELS: Record<string, string> = { base44: "Base44", wix: "Wix", gohighlevel: "GoHighLevel", shopify: "Shopify", llc: "LLC", businessbanking: "Business Banking" };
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
  sub_id_2: string | null;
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

export async function loadAffcon(): Promise<{ events: TrackerEvent[]; extraAccounts: { key: string; label: string }[] }> {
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
  const select = "action_id,affiliate_id,brand,event_type,status,commission_amount,billing_period,plan,affiliate_local_date,sub_id_2";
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
        sharedId: r.sub_id_2?.trim() || null,
        source: "affiliateconsulting",
      };
    });
  return { events, extraAccounts };
}

// ---------- Launch Partners (webhook -> Airtable) ----------
export async function loadLaunchPartners(): Promise<TrackerEvent[]> {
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

// ---------- Per-software Scorecard (Airtable) ----------
// Offers with no live affiliate feed — LLC, and Business Banking once it starts — come from
// each client's Scorecard, where the team logs "<Software> – Signups" (one Signup = one sale)
// and "<Software> – Total Cash" per day. One synthetic purchase is emitted per logged sale,
// the day's cash split evenly across them (these are flat-CPA offers, so that matches reality).
const SCORECARD_SOURCES: { account: AccountKey; client: string; base: string; table: string }[] = [
  { account: "ad-ventur", client: "Bronson", base: "appiMw8gpaLv2WITA", table: "tblOMLyTcuhDwUZbF" },
  { account: "setterhq", client: "Aaron", base: "appuxfqSlDCFgNzn0", table: "tblRdiOjEHQgth0TN" },
];
const SCORECARD_OFFERS: { label: string; brand: string }[] = [
  { label: "LLC", brand: "llc" },
  { label: "Business Banking", brand: "businessbanking" },
];
const toNum = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/[^0-9.-]/g, "")) || 0);

async function loadScorecard(): Promise<TrackerEvent[]> {
  const out: TrackerEvent[] = [];
  await Promise.all(
    SCORECARD_SOURCES.map(async (s) => {
      const records = await airtableListAll<Record<string, unknown>>(s.base, s.table, {}, 120);
      for (const rec of records) {
        const f = rec.fields;
        const date = typeof f.Date === "string" ? f.Date.slice(0, 10) : null;
        if (!date) continue;
        for (const o of SCORECARD_OFFERS) {
          const count = toNum(f[`${o.label} \u2013 Signups`]);
          const cash = toNum(f[`${o.label} \u2013 Total Cash`]);
          if (count <= 0 && cash <= 0) continue;
          const n = Math.max(count, cash > 0 ? 1 : 0);
          for (let i = 0; i < n; i++) {
            out.push({
              id: `scorecard-${s.account}-${o.brand}-${date}-${i}`,
              date,
              account: s.account,
              brand: o.brand,
              type: "purchase",
              status: "LOGGED",
              reversed: false,
              cash: cash / n,
              billing: null,
              plan: null,
              source: "scorecard",
            });
          }
        }
      }
    })
  );
  return out;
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
  const [affcon, lp, closes, scorecard] = await Promise.all([
    loadAffcon().then(
      (v) => (sources.push({ source: "Affiliate Consulting (Base44, Wix, Shopify)", ok: true, message: "Live", events: v.events.length }), v),
      (e: Error) => (sources.push({ source: "Affiliate Consulting (Base44, Wix, Shopify)", ok: false, message: e.message, events: 0 }), { events: [], extraAccounts: [] })
    ),
    loadLaunchPartners().then(
      (v) => (sources.push({ source: "Launch Partners (GoHighLevel)", ok: true, message: v.length ? "Webhook" : "Webhook, no conversions yet", events: v.length }), v),
      (e: Error) => (sources.push({ source: "Launch Partners (GoHighLevel)", ok: false, message: e.message, events: 0 }), [] as TrackerEvent[])
    ),
    loadCloses(),
    loadScorecard().then(
      (v) => (sources.push({ source: "Per-software Scorecard (LLC, Business Banking)", ok: true, message: "Airtable", events: v.length }), v),
      (e: Error) => (sources.push({ source: "Per-software Scorecard (LLC, Business Banking)", ok: false, message: e.message, events: 0 }), [] as TrackerEvent[])
    ),
  ]);
  const accounts = [
    ...ACCOUNTS.map((a) => ({ key: a.key, label: a.label, client: a.client, hasPcn: !!a.pcn })),
    ...affcon.extraAccounts.map((a) => ({ ...a, client: null, hasPcn: false })),
  ];
  // Monthly vs yearly only matters for Base44 (user 2026-12-26).
  const events = [...affcon.events, ...lp, ...scorecard].map((e) => (e.brand === "base44" ? e : { ...e, billing: null }));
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

function computeMetrics(events: TrackerEvent[]): Metrics {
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
    if (e.source === "affiliateconsulting" || e.source === "launchpartners") withSignup++;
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

  return m;
}

/** Attribution: never today; both sides cut at yesterday, minus the tool's free trial days. */
function computeAttribution(events: TrackerEvent[], closes: Close[], hasPcn: boolean, start: string | null, end: string | null): Metrics["attribution"] {
  const through = attributionThrough();
  const attEnd = end && end < through ? end : through;
  // A sale is matched to the day its deal was logged; a deal counts once its wait is over.
  const inAtt = (logged: string, brand: string) =>
    (!start || logged >= start) && (!end || logged <= end) && addDaysToDateString(logged, attributionWaitDays(brand)) <= through;
  const loggedOn = (e: TrackerEvent) => addDaysToDateString(e.date, -attributionWaitDays(e.brand));
  const portalPurchases = events.filter((e) => e.type === "purchase" && !e.reversed && inAtt(loggedOn(e), e.brand)).length;
  const closeCount = closes.filter((c) => inAtt(c.date, c.brand)).length;
  return {
    portalPurchases,
    closes: closeCount,
    rate: hasPcn && closeCount ? portalPurchases / closeCount : null,
    hasPcn,
    through: attEnd,
  };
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
  // Not cut to the range first: a Shopify sale can land days after the range its deal was logged in.
  const salesFor = (acct: string, br: string) =>
    data.events.filter((e) => pcnAccounts.has(e.account) && (acct === "all" || e.account === acct) && (br === "all" || e.brand === br));

  const metricsFor = (evts: TrackerEvent[], acct: string, br: string): Metrics => {
    const hasPcn = acct === "all" ? pcnAccounts.size > 0 : pcnAccounts.has(acct);
    return { ...computeMetrics(evts), attribution: computeAttribution(salesFor(acct, br), closesFor(acct, br), hasPcn, start, end) };
  };

  const totals = metricsFor(scoped, account, brand);

  const byAccount = data.accounts
    .filter((a) => accountOk(a.key))
    .map((a) => ({ key: a.key, label: a.label, client: a.client, ...metricsFor(scoped.filter((e) => e.account === a.key), a.key, brand) }));

  const order = ["base44", "wix", "gohighlevel", "shopify", "llc", "businessbanking"];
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
