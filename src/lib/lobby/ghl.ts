/** Each offer's GoHighLevel reads for the Ranked Lobby, never faster than one request a second. */
import { isSalesCallStage, LOBBY_CONFIG, stagesFromNames, type LobbyOffer, type StageSets } from "./offers";
import type { Call, Opp, User } from "./score";

const API = "https://services.leadconnectorhq.com";

function env(offer: LobbyOffer) {
  const { pitEnv, locationEnv } = LOBBY_CONFIG[offer].ghl;
  const pit = process.env[pitEnv];
  const locationId = process.env[locationEnv];
  if (!pit || !locationId) throw new Error(`Missing ${pitEnv} or ${locationEnv}`);
  return { pit, locationId };
}

let gate: Promise<unknown> = Promise.resolve();
function throttled<T>(run: () => Promise<T>): Promise<T> {
  const result = gate.then(run);
  gate = result.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 1000)));
  return result;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function get(offer: LobbyOffer, path: string, query: Record<string, string>, version = "2021-07-28"): Promise<any> {
  const { pit } = env(offer);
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

const userCache = new Map<LobbyOffer, { at: number; users: User[] }>();
export async function lobbyUsers(offer: LobbyOffer): Promise<User[]> {
  const cached = userCache.get(offer);
  if (cached && Date.now() - cached.at < 3600_000) return cached.users;
  const body = await get(offer, "/users/", { locationId: env(offer).locationId });
  const users = (body.users ?? []).map((u: { id: string; name: string }) => ({ id: u.id, name: u.name }));
  userCache.set(offer, { at: Date.now(), users });
  return users;
}

export type PipelineInfo = { id: string; name: string; stages: { id: string; name: string }[] };
/** The offer's scoring stages: fixed ids, or sorted from its pipelines' stage names. */
export async function lobbyStages(offer: LobbyOffer): Promise<{ stages: StageSets; pipelines: PipelineInfo[] }> {
  const config = LOBBY_CONFIG[offer];
  if (config.stages) return { stages: config.stages, pipelines: [] };
  const body = await get(offer, "/opportunities/pipelines", { locationId: env(offer).locationId });
  const pipelines: PipelineInfo[] = (body.pipelines ?? [])
    .filter((p: { id: string }) => config.ghl.pipelines.includes(p.id))
    .map((p: PipelineInfo) => ({ id: p.id, name: p.name, stages: (p.stages ?? []).map((s) => ({ id: s.id, name: s.name })) }));
  return { stages: stagesFromNames(pipelines, config.ghl.pipelines[0]), pipelines };
}

const iso = (v: unknown) => (v ? new Date(v as string | number).toISOString() : "");

/** Every deal in the first pipeline; in later pipelines only the deals sitting in a sales-call stage. */
export async function lobbyOpps(offer: LobbyOffer, pipelines: PipelineInfo[] = []): Promise<Opp[]> {
  const out: Opp[] = [];
  const [first, ...rest] = LOBBY_CONFIG[offer].ghl.pipelines;
  await pipelineOpps(offer, first, out);
  for (const id of rest) {
    const stages = pipelines.find((p) => p.id === id)?.stages.filter((s) => isSalesCallStage(s.name)) ?? [];
    for (const stage of stages) await pipelineOpps(offer, id, out, stage.id);
  }
  return out;
}

async function pipelineOpps(offer: LobbyOffer, pipeline: string, out: Opp[], stageId?: string): Promise<void> {
  let after: Record<string, string> = {};
  for (let page = 0; page < 100; page++) {
    const query: Record<string, string> = { location_id: env(offer).locationId, pipeline_id: pipeline, status: "all", limit: "100", ...after };
    if (stageId) query.pipeline_stage_id = stageId;
    const body = await get(offer, "/opportunities/search", query);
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
    if (!m?.nextPage || !list.length) return;
    after = { startAfter: String(m.startAfter), startAfterId: String(m.startAfterId) };
  }
}

export async function lobbyCalls(offer: LobbyOffer, since: Date, until: Date): Promise<Call[]> {
  const seen = new Map<string, Call>();
  let cursor = "";
  for (let page = 0; page < 200; page++) {
    const q: Record<string, string> = {
      locationId: env(offer).locationId, channel: "Call", startDate: since.toISOString(), endDate: until.toISOString(), limit: "100",
    };
    if (cursor) q.cursor = cursor;
    const body = await get(offer, "/conversations/messages/export", q, "2021-04-15");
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
export async function contactNoteDates(offer: LobbyOffer, contactId: string): Promise<string[]> {
  const body = await get(offer, `/contacts/${contactId}/notes`, {});
  return (body.notes ?? []).map((n: { dateAdded?: string }) => iso(n.dateAdded)).filter(Boolean);
}
