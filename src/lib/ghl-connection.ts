/* eslint-disable @typescript-eslint/no-explicit-any */
/** Reads each offer's opt-ins and calls from GHL for the connection rate (see connection-rate.ts). */
import { BRONSON_BASE44_FROM } from "@/lib/bronson-funnel";
import { normalizeEmail } from "@/lib/airtable/lead-source-lookup";
import { getAaronOrders } from "@/lib/airtable/tables-aaron";
import { connectionByDay, isUsaNumber, PAID_TAGS, type ConnectionDay, type GhlConnection, type GhlLead } from "@/lib/connection-rate";
import { cortanaData } from "@/lib/cortana-data";
import { addDaysToDateString, easternDateString } from "@/lib/date-range";
import { FRONT_END_FROM } from "@/lib/front-end-metrics";
import { playbookBuyers } from "@/lib/low-ticket-orders";
import { staleWhileRevalidate } from "@/lib/swr-cache";

const DAY = 24 * 60 * 60;
const BUYER_TAG = "ai-store-unlock-buyer";
const MIN_SECONDS = 60;
/** Midnight Eastern is 4 or 5 AM UTC; a few hours either way only moves which block a record is read in. */
const utc = (date: string) => `${date}T05:00:00.000Z`;

type Account = { offer: "bronson" | "aaron"; pit: string | undefined; locationId: string; /** First opt-in day counted. */ from: string };
/** Aaron's first day with opt-ins and calls. */
export const AARON_CONNECTION_FROM = "2026-11-28";
const account = (offer: Account["offer"]): Account =>
  offer === "bronson"
    ? { offer, pit: process.env.GHL_BRONSON_PIT, locationId: process.env.GHL_BRONSON_LOCATION_ID ?? "", from: BRONSON_BASE44_FROM }
    : { offer, pit: process.env.GHL_AARON_PIT, locationId: process.env.GHL_AARON_LOCATION_ID ?? "", from: AARON_CONNECTION_FROM };

async function ghl({ offer, pit }: Account, path: string, version: string, body?: unknown): Promise<any> {
  if (!pit) throw new Error(`Missing GHL token for ${offer}`);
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

type Contact = { id: string; date: string; tags: string[]; email: string | null; phone?: string | null; usa: boolean };
/** `calls` is each contact's latest day with a 1+ minute call in the block. */
type Block = { leads: Contact[]; calls: [string, string][] };

async function searchContacts(acc: Account, filters: unknown[]): Promise<Contact[]> {
  const out: Contact[] = [];
  let searchAfter: unknown;
  for (let page = 0; page < 50; page++) {
    const { contacts = [] } = await ghl(acc, "/contacts/search", "2021-07-28", {
      locationId: acc.locationId,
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
        phone: c.phone ? String(c.phone) : null,
        usa: isUsaNumber(c.phone),
      });
    }
    searchAfter = contacts.at(-1)?.searchAfter;
    if (contacts.length < 100 || !searchAfter) break;
  }
  return out;
}

/** Leads added and people reached between two dates (`to` not included). */
async function readBlock(acc: Account, from: string, to: string): Promise<Block> {
  const { locationId } = acc;
  const readCalls = async () => {
    const reached = new Map<string, string>();
    let cursor = "";
    for (let page = 0; page < 200; page++) {
      const q = new URLSearchParams({ locationId, channel: "Call", startDate: utc(from), endDate: utc(to), limit: "100", ...(cursor ? { cursor } : {}) });
      const { messages = [], nextCursor } = await ghl(acc, `/conversations/messages/export?${q}`, "2021-04-15");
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
    searchContacts(acc, [{ field: "dateAdded", operator: "range", value: { gte: utc(from), lte: utc(to) } }]),
    readCalls(),
  ]);
  return { leads, calls };
}

/** AI Store Unlock buyers, whenever they first came in, with the day they bought (Cortana's; GHL's own date if it has none). */
type Buyer = Contact & { bought: string };
async function readBronsonBuyers(acc: Account): Promise<Buyer[]> {
  const [contacts, cortana] = await Promise.all([
    searchContacts(acc, [{ field: "tags", operator: "contains", value: BUYER_TAG }]),
    cortanaData().then((c) => c.buyers, () => []),
  ]);
  const bought = new Map(cortana.flatMap((b) => (b.email ? [[b.email.trim().toLowerCase(), b.date] as const] : [])));
  return contacts
    .filter((c) => c.tags.includes(BUYER_TAG))
    .map((c) => ({ ...c, bought: bought.get(c.email ?? "") ?? c.date }))
    .filter((c) => c.bought >= FRONT_END_FROM);
}

/** Aaron's Playbook buyers, found among his leads by the email they paid with. */
async function readAaronBuyers(leads: Contact[]): Promise<Buyer[]> {
  const byEmail = new Map(leads.flatMap((c) => (c.email ? [[c.email, c] as const] : [])));
  return playbookBuyers(await getAaronOrders()).flatMap((o) => {
    const contact = byEmail.get(normalizeEmail(o.email) ?? "");
    return contact ? [{ ...contact, bought: o.date! }] : [];
  });
}

type Days = [string, ConnectionDay][];
type Connection = { all: Days; usa: Days; /** Emails and 10-digit phones of paid leads. */ paid: string[] };
async function readConnection(acc: Account): Promise<Connection> {
  const end = addDaysToDateString(easternDateString(), 1);
  const blocks: Block[] = [];
  // Week by week: finished weeks are kept for a day, the running one is always read live.
  for (let from = acc.from; from < end; from = addDaysToDateString(from, 7)) {
    const to = addDaysToDateString(from, 7);
    blocks.push(to < end ? await staleWhileRevalidate(`${acc.offer}-ghl-connection-v3-${from}`, () => readBlock(acc, from, to), DAY, 7 * DAY) : await readBlock(acc, from, end));
  }
  const buyers = acc.offer === "bronson" ? await readBronsonBuyers(acc) : await readAaronBuyers(blocks.flatMap((b) => b.leads));
  const bought = new Map(buyers.map((b) => [b.id, b.bought]));
  const lastCall = new Map<string, string>();
  for (const [id, date] of blocks.flatMap((b) => b.calls)) if (date > (lastCall.get(id) ?? "")) lastCall.set(id, date);
  // A Bronson buyer from before Dec 15 isn't in any block; they only count as a buyer.
  const contacts = new Map([...buyers.map((b) => ({ ...b, tags: [] as string[] })), ...blocks.flatMap((b) => b.leads)].map((c) => [c.id, c]));
  const leads: GhlLead[] = [...contacts.values()].map(({ id, date, tags, usa }) => ({ id, date, tags, usa, lastCall: lastCall.get(id) ?? null, bought: bought.get(id) ?? null }));
  const paid = [...contacts.values()]
    .filter((c) => bought.has(c.id) || c.tags.some((t) => PAID_TAGS.includes(t)))
    .flatMap((c) => [c.email, (c.phone ?? "").replace(/\D/g, "").slice(-10)])
    .filter((v): v is string => !!v && (v.includes("@") || v.length === 10));
  return { all: [...connectionByDay(leads)], usa: [...connectionByDay(leads.filter((l) => l.usa))], paid };
}

const connection = (offer: Account["offer"]) => staleWhileRevalidate(`${offer}-ghl-connection-v3`, () => readConnection(account(offer)), 10 * 60, DAY);

/** Connection per opt-in day: Bronson since Base44 came back (Dec 15), Aaron since his first leads (Nov 28). */
export async function getGhlConnection(offer: Account["offer"] = "bronson"): Promise<GhlConnection> {
  const { all, usa } = await connection(offer);
  return { all: new Map(all), usa: new Map(usa) };
}

/** Everybody Aaron's GHL has as a paid lead. His Leads table in Airtable is empty, so this is what tells paid sales from organic. */
export const getAaronPaidLeads = async (): Promise<Set<string>> => new Set((await connection("aaron")).paid);
