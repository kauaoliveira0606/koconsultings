import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { BRONSON_BASE_ID } from "@/lib/airtable/tables";

/**
 * Webhook receiver for the Launch Partners affiliate portal (launchpartners.affiliates.express),
 * Bronson's GoHighLevel account. Each conversion is upserted into Airtable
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

async function save(payload: Payload, webhookType: string) {
  const f = flatten(payload);
  const raw = JSON.stringify(payload);
  const id = pick(f, ["conversionid", "actionid", "eventid", "transactionid", "orderid", "id"]);
  const amount = Number(pick(f, ["affiliaterevenue", "commission", "commissionamount", "payout", "revenue", "amount"]).replace(/[$,]/g, ""));
  const fields: Payload = {
    Key: id || `noid-${createHash("sha1").update(raw + randomUUID()).digest("hex").slice(0, 16)}`,
    Date: easternDay(pick(f, ["conversiondate", "eventdate", "date", "createdat", "timestamp"])),
    Brand: pick(f, ["brandname", "brand", "brandslug", "campaignname", "campaign"]) || "GoHighLevel",
    Event: pick(f, ["eventtype", "event", "type", "conversiontype"]) || webhookType,
    Status: pick(f, ["status", "state"]),
    "Billing Period": pick(f, ["billingperiod", "billingcycle", "interval", "period"]),
    Plan: pick(f, ["planname", "plan", "product", "productname"]),
    "Webhook Type": webhookType,
    Raw: raw.slice(0, 90_000),
    "Received At": new Date().toISOString(),
  };
  if (Number.isFinite(amount)) fields.Commission = amount;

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
  const text = await request.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { body: text };
  }
  const b = body as Payload | null;
  const webhookType = String(request.headers.get("x-webhook-event") ?? b?.event ?? b?.type ?? "");
  const list = Array.isArray(body) ? body : Array.isArray(b?.data) ? (b!.data as unknown[]) : [b?.data && typeof b.data === "object" ? { ...b, ...(b.data as Payload) } : body];
  try {
    for (const ev of list.slice(0, 100)) await save((ev ?? {}) as Payload, webhookType);
  } catch (err) {
    console.error("launch-partners postback", err);
    return Response.json({ error: "Could not save" }, { status: 502 });
  }
  return Response.json({ ok: true, received: Math.min(list.length, 100) });
}
