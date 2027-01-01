/* eslint-disable @typescript-eslint/no-explicit-any */
/** Reads Bronson's opt-ins and calls from GHL for the connection rate (see connection-rate.ts). */
import { BRONSON_BASE44_FROM } from "@/lib/bronson-funnel";
import { connectionByDay, type ConnectionDay, type GhlLead } from "@/lib/connection-rate";
import { addDaysToDateString, easternDateString } from "@/lib/date-range";
import { staleWhileRevalidate } from "@/lib/swr-cache";

const DAY = 24 * 60 * 60;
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

type Block = { leads: Omit<GhlLead, "connected">[]; connected: string[] };

/** Leads added and people reached between two dates (`to` not included). */
async function readBlock(from: string, to: string): Promise<Block> {
  const locationId = process.env.GHL_BRONSON_LOCATION_ID ?? "";
  const readLeads = async () => {
    const leads: Block["leads"] = [];
    let searchAfter: unknown;
    for (let page = 0; page < 50; page++) {
      const { contacts = [] } = await ghl("/contacts/search", "2021-07-28", {
        locationId,
        pageLimit: 100,
        ...(searchAfter ? { searchAfter } : {}),
        filters: [{ field: "dateAdded", operator: "range", value: { gte: utc(from), lte: utc(to) } }],
      });
      for (const c of contacts) leads.push({ id: c.id, date: easternDateString(new Date(c.dateAdded)), tags: (c.tags ?? []).map((t: unknown) => String(t).toLowerCase().trim()) });
      searchAfter = contacts.at(-1)?.searchAfter;
      if (contacts.length < 100 || !searchAfter) break;
    }
    return leads;
  };
  const readCalls = async () => {
    const reached = new Set<string>();
    let cursor = "";
    for (let page = 0; page < 200; page++) {
      const q = new URLSearchParams({ locationId, channel: "Call", startDate: utc(from), endDate: utc(to), limit: "100", ...(cursor ? { cursor } : {}) });
      const { messages = [], nextCursor } = await ghl(`/conversations/messages/export?${q}`, "2021-04-15");
      for (const m of messages) if (m.contactId && m.messageType === "TYPE_CALL" && Number(m.meta?.call?.duration) >= MIN_SECONDS) reached.add(m.contactId);
      cursor = nextCursor ?? "";
      if (!cursor || messages.length < 100) break;
    }
    return [...reached];
  };
  const [leads, connected] = await Promise.all([readLeads(), readCalls()]);
  return { leads, connected };
}

async function readConnection(): Promise<[string, ConnectionDay][]> {
  const end = addDaysToDateString(easternDateString(), 1);
  const blocks: Block[] = [];
  // Week by week: finished weeks are kept for a day, the running one is always read live.
  for (let from = BRONSON_BASE44_FROM; from < end; from = addDaysToDateString(from, 7)) {
    const to = addDaysToDateString(from, 7);
    blocks.push(to < end ? await staleWhileRevalidate(`bronson-ghl-connection-${from}`, () => readBlock(from, to), DAY, 7 * DAY) : await readBlock(from, end));
  }
  const reached = new Set(blocks.flatMap((b) => b.connected));
  const leads = new Map(blocks.flatMap((b) => b.leads).map((l) => [l.id, { ...l, connected: reached.has(l.id) }]));
  return [...connectionByDay([...leads.values()])];
}

/** Connection per opt-in day since Base44 came back (Dec 15). */
export async function getGhlConnection(): Promise<Map<string, ConnectionDay>> {
  return new Map(await staleWhileRevalidate("bronson-ghl-connection-v1", readConnection, 10 * 60, DAY));
}
