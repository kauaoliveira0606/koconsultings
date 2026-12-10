import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { AARON_BASE_ID } from "@/lib/airtable/tables-aaron";

/**
 * Webhook / postback receiver for Aaron's affiliate platform.
 * Takes the platform's signed JSON POST and logs every event into
 * "Affiliate Webhook Events" in Aaron's base, raw payload included.
 *
 * It does NOT feed the Attribution section yet: the portal collector
 * (n8n mihK7DL5Ihs0seTw) stays the source until real events are checked against it.
 *
 * Outside the dashboard login (see proxy.ts matcher), so it checks itself: ?key=
 * plus the platform's signature, X-AC-Signature: t=<unix seconds>,v1=<hex>, where
 * v1 = HMAC-SHA256(whsec_..., t + "." + raw body).
 */
export const dynamic = "force-dynamic";

const TABLE = "Affiliate Webhook Events";

function authorized(key: string | null): boolean {
  const expected = process.env.AARON_POSTBACK_KEY;
  if (!expected || !key) return false;
  const a = Buffer.from(key);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function signed(header: string | null, body: string): boolean {
  const secret = process.env.AARON_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 300 || Number.isNaN(Number(t))) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${body}`).digest("hex"));
  return parts.some(([k, v]) => {
    const got = Buffer.from(v ?? "");
    return k === "v1" && got.length === expected.length && timingSafeEqual(got, expected);
  });
}

type Payload = Record<string, unknown>;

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

function pick(fields: Map<string, string>, names: string[]): string {
  for (const n of names) {
    const v = fields.get(n);
    // An unfilled placeholder like {commission} or [status] is not a value.
    if (v && !/^[{[].*[}\]]$/.test(v)) return v;
  }
  return "";
}

function easternDay(raw: string): string {
  const n = Number(raw);
  const parsed = raw ? new Date(Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : raw) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

async function save(payload: Payload, method: string, eventName: string, deliveryId: string) {
  const f = flatten(payload);
  const actionId = pick(f, ["actionid", "eventid", "transactionid", "txid", "conversionid", "orderid", "id"]);
  const eventType = pick(f, ["eventtype", "event", "type", "actionname", "goal"]) || eventName;
  const amount = Number(pick(f, ["commissionamount", "commission", "payout", "amount"]).replace(/[$,]/g, ""));
  const raw = JSON.stringify(payload);
  // Same event sent again (retry, status change, reversal) updates its row.
  const key = actionId
    ? `${actionId}::${eventType.toLowerCase()}`
    : // A retry reuses the delivery id, so it lands on the same row.
      `noid-${createHash("sha1").update(deliveryId ? deliveryId + raw : raw + randomUUID()).digest("hex").slice(0, 16)}`;

  const fields: Payload = {
    Key: key,
    "Received At": new Date().toISOString(),
    Date: easternDay(pick(f, ["eventdate", "date", "timestamp", "createdat", "datetime"])),
    "Event Type": eventType,
    Status: pick(f, ["status", "state"]),
    Brand: pick(f, ["brand", "program", "campaignname", "campaign", "offer"]),
    "Shared ID": pick(f, ["subid2", "sharedid", "sub2"]),
    "Action ID": actionId,
    Method: method,
    Raw: raw.slice(0, 90_000),
  };
  if (Number.isFinite(amount) && amount !== 0) fields.Commission = amount;

  const res = await fetch(`https://api.airtable.com/v0/${AARON_BASE_ID}/${encodeURIComponent(TABLE)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${process.env.AIRTABLE_PAT}`, "Content-Type": "application/json" },
    body: JSON.stringify({ performUpsert: { fieldsToMergeOn: ["Key"] }, records: [{ fields }], typecast: true }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Airtable ${res.status}: ${await res.text()}`);
}

async function handle(request: Request) {
  const url = new URL(request.url);
  if (!authorized(url.searchParams.get("key"))) {
    return Response.json({ error: "Invalid key" }, { status: 401 });
  }
  const query: Payload = Object.fromEntries(url.searchParams);
  delete query.key;

  const text = request.method === "POST" ? await request.text() : "";
  if (!signed(request.headers.get("x-ac-signature"), text)) {
    return Response.json({ error: "Invalid signature" }, { status: 401 });
  }
  const eventName = request.headers.get("x-ac-event") ?? "";
  const deliveryId = request.headers.get("x-ac-delivery") ?? "";

  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { body: text };
    }
  }

  // A batch (JSON array) is one row per event.
  const events = Array.isArray(body) ? body : [body];
  try {
    for (const event of events.slice(0, 100)) {
      const payload: Payload = {
        ...query,
        ...(event && typeof event === "object" ? (event as Payload) : event ? { body: event } : {}),
      };
      await save(payload, request.method, eventName, deliveryId);
    }
  } catch (err) {
    console.error("aaron postback", err);
    // A non-200 makes the sender retry instead of dropping the event.
    return Response.json({ error: "Could not save" }, { status: 502 });
  }
  return Response.json({ ok: true, received: Math.min(events.length, 100) });
}

export const POST = handle;
