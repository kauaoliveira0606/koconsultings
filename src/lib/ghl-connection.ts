/* eslint-disable @typescript-eslint/no-explicit-any */
/** Reads Bronson's opt-ins and calls from GHL for the connection rate (see connection-rate.ts). */
import { BRONSON_BASE44_FROM } from "@/lib/bronson-funnel";
import { connectionByDay, isUsaNumber, type ConnectionDay, type GhlConnection, type GhlLead } from "@/lib/connection-rate";
import { cortanaData } from "@/lib/cortana-data";
import { addDaysToDateString, easternDateString } from "@/lib/date-range";
import { FRONT_END_FROM } from "@/lib/front-end-metrics";
import { staleWhileRevalidate } from "@/lib/swr-cache";

const DAY = 24 * 60 * 60;
const BUYER_TAG = "ai-store-unlock-buyer";
const MIN_SECONDS = 60;
/** Midnight Eastern is 4 or 5 AM UTC; a few hours either way only moves which block a record is read in. */
const utc = (date: string) => `${date}T05:00:00.000Z`;

async function ghl(path: string, version: string, body?: unknown): Promise<any> {
  const pit = process.env.GHL_BRONSON_PIT;
  if (!pit) throw new Error("Missing GHL_BRONSON_PIT");
  let status = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`https://services.leadconnectorhq.com${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${pit}`, Version: version, "Content-Type": "application/json", Accept: "application/json", "User-Agent": "Mozilla/5.0" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
    });
    if (res.ok) return res.json();
    status = res.status;
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  throw new Error(`GHL ${path.split("?")[0]} failed (${status})`);
}

type Contact = { id: string; date: string; tags: string[]; email: string | null; usa: boolean };
/** `calls` is each contact's latest day with a 1+ minute call in the block. */
type Block = { leads: Contact[]; calls: [string, string][] };

async function searchContacts(filters: unknown[]): Promise<Contact[]> {
  const out: Contact[] = [];
  let searchAfter: unknown;
  for (let page = 0; page < 50; page++) {
    const { contacts = [] } = await ghl("/contacts/search", "2021-07-28", {
      locationId: process.env.GHL_BRONSON_LOCATION_ID ?? "",
      pageLimit: 100,
      ...(searchAfter ? { searchAfter } : {}),
      filters,
    });
    for (const c of contacts) {
      out.push({
        id: c.id,
        date: easternDateString(new Date(c.dateAdded)),
        tags: (c.tags ?? []).map((t: unknown) => String(t).toLowerCase().trim()),
        email: c.email ? String(c.email).trim().toLowerCase() : null,
        usa: isUsaNumber(c.phone),
      });
    }
    searchAfter = contacts.at(-1)?.searchAfter;
    if (contacts.length < 100 || !searchAfter) break;
  }
  return out;
}

/** Leads added and people reached between two dates (`to` not included). */
async function readBlock(from: string, to: string): Promise<Block> {
  const locationId = process.env.GHL_BRONSON_LOCATION_ID ?? "";
  const readCalls = async () => {
    const reached = new Map<string, string>();
    let cursor = "";
    for (let page = 0; page < 200; page++) {
      const q = new URLSearchParams({ locationId, channel: "Call", startDate: utc(from), endDate: utc(to), limit: "100", ...(cursor ? { cursor } : {}) });
      const { messages = [], nextCursor } = await ghl(`/conversations/messages/export?${q}`, "2021-04-15");
      for (const m of messages) {
        if (!m.contactId || m.messageType !== "TYPE_CALL" || !(Number(m.meta?.call?.duration) >= MIN_SECONDS)) continue;
        const date = easternDateString(new Date(m.dateAdded));
        if (date > (reached.get(m.contactId) ?? "")) reached.set(m.contactId, date);
      }
      cursor = nextCursor ?? "";
      if (!cursor || messages.length < 100) break;
    }
    return [...reached];
  };
  const [leads, calls] = await Promise.all([
    searchContacts([{ field: "dateAdded", operator: "range", value: { gte: utc(from), lte: utc(to) } }]),
    readCalls(),
  ]);
  return { leads, calls };
}

/** AI Store Unlock buyers, whenever they first came in, with the day they bought (Cortana's; GHL's own date if it has none). */
async function readBuyers(): Promise<(Contact & { bought: string })[]> {
  const [contacts, cortana] = await Promise.all([
    searchContacts([{ field: "tags", operator: "contains", value: BUYER_TAG }]),
    cortanaData().then((c) => c.buyers, () => []),
  ]);
  const bought = new Map(cortana.flatMap((b) => (b.email ? [[b.email.trim().toLowerCase(), b.date] as const] : [])));
  return contacts
    .filter((c) => c.tags.includes(BUYER_TAG))
    .map((c) => ({ ...c, bought: bought.get(c.email ?? "") ?? c.date }))
    .filter((c) => c.bought >= FRONT_END_FROM);
}

type Days = [string, ConnectionDay][];
async function readConnection(): Promise<{ all: Days; usa: Days }> {
  const end = addDaysToDateString(easternDateString(), 1);
  const blocks: Block[] = [];
  // Week by week: finished weeks are kept for a day, the running one is always read live.
  for (let from = BRONSON_BASE44_FROM; from < end; from = addDaysToDateString(from, 7)) {
    const to = addDaysToDateString(from, 7);
    blocks.push(to < end ? await staleWhileRevalidate(`bronson-ghl-connection-v3-${from}`, () => readBlock(from, to), DAY, 7 * DAY) : await readBlock(from, end));
  }
  const buyers = await readBuyers();
  const bought = new Map(buyers.map((b) => [b.id, b.bought]));
  const lastCall = new Map<string, string>();
  for (const [id, date] of blocks.flatMap((b) => b.calls)) if (date > (lastCall.get(id) ?? "")) lastCall.set(id, date);
  // A buyer from before Dec 15 isn't in any block; they only count as a buyer.
  const contacts = new Map([...buyers.map((b) => ({ ...b, tags: [] as string[] })), ...blocks.flatMap((b) => b.leads)].map((c) => [c.id, c]));
  const leads: GhlLead[] = [...contacts.values()].map(({ id, date, tags, usa }) => ({ id, date, tags, usa, lastCall: lastCall.get(id) ?? null, bought: bought.get(id) ?? null }));
  return { all: [...connectionByDay(leads)], usa: [...connectionByDay(leads.filter((l) => l.usa))] };
}

/** Connection per opt-in day since Base44 came back (Dec 15). */
export async function getGhlConnection(): Promise<GhlConnection> {
  const { all, usa } = await staleWhileRevalidate("bronson-ghl-connection-v3", readConnection, 10 * 60, DAY);
  return { all: new Map(all), usa: new Map(usa) };
}
