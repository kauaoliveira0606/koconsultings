/** Aaron's GoHighLevel reads for the Ranked Lobby, never faster than one request a second. */
import type { Call, Opp, User } from "./score";

const API = "https://services.leadconnectorhq.com";
const PIPELINE = "w7cM5INXeZzlkEmxACiU"; // Base44

function env() {
  const pit = process.env.GHL_AARON_PIT;
  const locationId = process.env.GHL_AARON_LOCATION_ID;
  if (!pit || !locationId) throw new Error("Missing GHL_AARON_PIT or GHL_AARON_LOCATION_ID");
  return { pit, locationId };
}

let gate: Promise<unknown> = Promise.resolve();
function throttled<T>(run: () => Promise<T>): Promise<T> {
  const result = gate.then(run);
  gate = result.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 1000)));
  return result;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function get(path: string, query: Record<string, string>, version = "2021-07-28"): Promise<any> {
  const { pit } = env();
  const url = `${API}${path}?${new URLSearchParams(query)}`;
  for (let attempt = 0; ; attempt++) {
    const res = await throttled(() =>
      fetch(url, { headers: { Authorization: `Bearer ${pit}`, Version: version, Accept: "application/json" }, cache: "no-store" })
    );
    if (res.ok) return res.json();
    if (attempt >= 3 || (res.status !== 429 && res.status < 500)) throw new Error(`GHL ${path} failed (${res.status})`);
    await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
  }
}

let userCache: { at: number; users: User[] } | null = null;
export async function lobbyUsers(): Promise<User[]> {
  if (userCache && Date.now() - userCache.at < 3600_000) return userCache.users;
  const body = await get("/users/", { locationId: env().locationId });
  const users = (body.users ?? []).map((u: { id: string; name: string }) => ({ id: u.id, name: u.name }));
  userCache = { at: Date.now(), users };
  return users;
}

const iso = (v: unknown) => (v ? new Date(v as string | number).toISOString() : "");

export async function lobbyOpps(): Promise<Opp[]> {
  const out: Opp[] = [];
  let after: Record<string, string> = {};
  for (let page = 0; page < 100; page++) {
    const body = await get("/opportunities/search", { location_id: env().locationId, pipeline_id: PIPELINE, status: "all", limit: "100", ...after });
    const list = body.opportunities ?? [];
    for (const o of list) {
      const stages = new Map<string, string>();
      for (const s of o.stageTime?.stages ?? []) if (s.lastEventStartTime) stages.set(s.stageId, iso(s.lastEventStartTime));
      if (o.pipelineStageId && !stages.has(o.pipelineStageId)) stages.set(o.pipelineStageId, iso(o.lastStageChangeAt ?? o.createdAt));
      out.push({
        id: o.id,
        name: (o.name || o.contact?.name || "Unnamed deal").replace(/ - Free Course$/i, ""),
        contactId: o.contactId,
        email: o.contact?.email ?? "",
        stageId: o.pipelineStageId,
        status: o.status,
        assignedTo: o.assignedTo ?? null,
        value: Number(o.monetaryValue) || 0,
        lostReasonId: o.lostReasonId ?? null,
        createdAt: iso(o.createdAt),
        statusChangedAt: iso(o.lastStatusChangeAt ?? o.updatedAt ?? o.createdAt),
        stages: [...stages].map(([id, at]) => ({ id, at })),
      });
    }
    const m = body.meta;
    if (!m?.nextPage || !list.length) return out;
    after = { startAfter: String(m.startAfter), startAfterId: String(m.startAfterId) };
  }
  return out;
}

export async function lobbyCalls(since: Date, until: Date): Promise<Call[]> {
  const seen = new Map<string, Call>();
  let cursor = "";
  for (let page = 0; page < 200; page++) {
    const q: Record<string, string> = {
      locationId: env().locationId, channel: "Call", startDate: since.toISOString(), endDate: until.toISOString(), limit: "100",
    };
    if (cursor) q.cursor = cursor;
    const body = await get("/conversations/messages/export", q, "2021-04-15");
    const messages = body.messages ?? [];
    for (const m of messages) {
      if (m.messageType !== "TYPE_CALL" || !m.contactId || !m.dateAdded) continue;
      seen.set(m.id, {
        id: m.id,
        contactId: m.contactId,
        userId: m.userId ?? null,
        at: iso(m.dateAdded),
        outbound: m.direction === "outbound",
        seconds: Number(m.meta?.call?.duration) || 0,
      });
    }
    cursor = body.nextCursor ?? "";
    if (!cursor || messages.length < 100) return [...seen.values()];
  }
  throw new Error("GHL call export did not finish in 200 pages");
}

/** Dates of the notes on a contact. */
export async function contactNoteDates(contactId: string): Promise<string[]> {
  const body = await get(`/contacts/${contactId}/notes`, {});
  return (body.notes ?? []).map((n: { dateAdded?: string }) => iso(n.dateAdded)).filter(Boolean);
}
