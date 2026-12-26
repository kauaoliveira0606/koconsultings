import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { LAUNCH_PARTNERS_AARON_PREFIX } from "@/lib/affiliate-tracker";
import { BRONSON_BASE_ID } from "@/lib/airtable/tables";

/**
 * Webhook receiver for the Launch Partners affiliate portal (launchpartners.affiliates.express),
 * Bronson's and Aaron's GoHighLevel accounts (Aaron's URL adds &account=aaron). Each conversion is upserted into Airtable
 * "Launch Partners Events" (Bronson base) on Key = conversion id, so a status change
 * or reversal updates the same row. Feeds the Affiliate Tracker on /agency/affiliates.
 *
 * Outside the dashboard login (proxy.ts matcher), so it checks ?key= against
 * LAUNCH_PARTNERS_POSTBACK_KEY. The full payload is kept in Raw.
 */
export const dynamic = "force-dynamic";

const TABLE = "tblkzZpaRQSc3NYrA";
type Payload = Record<string, unknown>;

function authorized(key: string | null): boolean {
  const expected = process.env.LAUNCH_PARTNERS_POSTBACK_KEY;
  if (!expected || !key) return false;
  const a = Buffer.from(key);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Lowercased, punctuation-free field names, nested objects included (shallowest wins). */
function flatten(input: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const queue: unknown[] = [input];
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== "object") continue;
    for (const [k, v] of Object.entries(node as Payload)) {
      if (v && typeof v === "object") queue.push(v);
      else if (v !== null && v !== undefined && String(v).trim() !== "") {
        const name = k.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!out.has(name)) out.set(name, String(v).trim());
      }
    }
  }
  return out;
}

const pick = (f: Map<string, string>, names: string[]) => names.map((n) => f.get(n)).find((v) => v) ?? "";

function easternDay(raw: string): string {
  const n = Number(raw);
  const parsed = raw ? new Date(Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : raw) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/**
 * Payload (from the portal's own preview, 2026-12-16):
 * { event: "conversion_lead" | "conversion_purchase" | "conversion_reversed",
 *   brand: { id, name: "High Level" },
 *   conversion: { actionId, eventType: "lead" | "purchase", status, plan, planName, promoCode ("yearly"...),
 *                 commission, reversedCommission (on reversals, where commission is 0), conversionDate },
 *   customer, lead, tracking: { subid1, subid2, subid3 } }
 * A reversal keeps the purchase's actionId + eventType, so it updates the purchase row in place.
 */
async function save(payload: Payload, webhookType: string, keyPrefix: string) {
  const f = flatten(payload);
  const raw = JSON.stringify(payload);
  const conv = (payload.conversion ?? {}) as Payload;
  const brandObj = payload.brand as Payload | string | undefined;
  const event = String(payload.event ?? webhookType ?? "");
  const eventType = String(conv.eventType ?? pick(f, ["eventtype", "type"]) ?? "").toLowerCase() || event.replace(/^conversion_/, "");
  // conversion.id is the portal's own id, the only one its history list shows (the backfill is
  // keyed on it); test payloads send 0, so those fall back to actionId.
  const actionId = String(conv.id || conv.actionId || pick(f, ["actionid", "conversionid", "transactionid", "orderid"]) || "");
  const reversed = event.includes("revers") || String(conv.status ?? "").toLowerCase() === "reversed";
  const amount = Number(reversed && conv.reversedCommission != null ? conv.reversedCommission : conv.commission ?? pick(f, ["commission", "affiliaterevenue", "payout"]));
  const billingHint = `${conv.promoCode ?? ""} ${conv.planName ?? ""} ${conv.plan ?? ""}`.toLowerCase();
  const fields: Payload = {
    Key: actionId ? `${keyPrefix}${actionId}::${eventType}` : `${keyPrefix}noid-${createHash("sha1").update(raw + randomUUID()).digest("hex").slice(0, 16)}`,
    Date: easternDay(String(conv.conversionDate ?? pick(f, ["conversiondate", "date", "createdat", "receivedat"]))),
    Brand: (typeof brandObj === "object" ? String(brandObj?.name ?? "") : String(brandObj ?? "")) || "GoHighLevel",
    Event: eventType || event,
    Status: reversed ? "REVERSED" : String(conv.status ?? pick(f, ["status"])).toUpperCase(),
    "Billing Period": /year|annual/.test(billingHint) ? "yearly" : /month/.test(billingHint) ? "monthly" : "",
    Plan: String(conv.planName ?? conv.plan ?? ""),
    "Webhook Type": event,
    Raw: raw.slice(0, 90_000),
    "Received At": new Date().toISOString(),
  };
  if (Number.isFinite(amount)) fields.Commission = amount;
  // A later event (e.g. a reversal) often leaves these blank: never wipe what an earlier event filled in.
  for (const k of ["Billing Period", "Plan", "Status"]) if (fields[k] === "") delete fields[k];

  const res = await fetch(`https://api.airtable.com/v0/${BRONSON_BASE_ID}/${TABLE}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${process.env.AIRTABLE_PAT}`, "Content-Type": "application/json" },
    body: JSON.stringify({ performUpsert: { fieldsToMergeOn: ["Key"] }, records: [{ fields }], typecast: true }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Airtable ${res.status}: ${await res.text()}`);
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (!authorized(url.searchParams.get("key"))) return Response.json({ error: "Invalid key" }, { status: 401 });
  const account = url.searchParams.get("account") ?? "bronson";
  if (account !== "bronson" && account !== "aaron") return Response.json({ error: "Unknown account" }, { status: 400 });
  const keyPrefix = account === "aaron" ? LAUNCH_PARTNERS_AARON_PREFIX : "";
  const text = await request.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { body: text };
  }
  const b = body as Payload | null;
  const webhookType = String(request.headers.get("x-webhook-event") ?? b?.event ?? b?.type ?? "");
  const list = Array.isArray(body) ? body : [body];
  try {
    for (const ev of list.slice(0, 100)) await save((ev ?? {}) as Payload, webhookType, keyPrefix);
  } catch (err) {
    console.error("launch-partners postback", err);
    return Response.json({ error: "Could not save" }, { status: 502 });
  }
  return Response.json({ ok: true, received: Math.min(list.length, 100) });
}
