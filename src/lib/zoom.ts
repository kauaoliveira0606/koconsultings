/**
 * Bronson's masterclass on Zoom: one recurring webinar (Mondays 7 PM ET), registration per session.
 * Server-to-Server OAuth (ZOOM_ACCOUNT_ID / ZOOM_CLIENT_ID / ZOOM_CLIENT_SECRET). A session's occurrence id is
 * its start time in epoch ms. Registrants come from /webinars/{id}/registrants, attendance from the past
 * webinar's participants (every join/leave, so the live room is exact).
 */

const ZOOM_API = "https://api.zoom.us/v2";
export const ZOOM_WEBINAR_ID = process.env.ZOOM_WEBINAR_ID || "86181580198";

let cached: { token: string; expires: number } | null = null;

async function token(): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const { ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET } = process.env;
  if (!ZOOM_ACCOUNT_ID || !ZOOM_CLIENT_ID || !ZOOM_CLIENT_SECRET) throw new Error("Missing Zoom credentials (ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET)");
  const res = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${ZOOM_ACCOUNT_ID}`, {
    method: "POST",
    headers: { Authorization: "Basic " + Buffer.from(`${ZOOM_CLIENT_ID}:${ZOOM_CLIENT_SECRET}`).toString("base64") },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Zoom token failed (${res.status})`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: body.access_token, expires: Date.now() + body.expires_in * 1000 };
  return cached.token;
}

export async function zoom<T>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string> } = {}): Promise<T> {
  const qs = init.query ? `?${new URLSearchParams(init.query)}` : "";
  const res = await fetch(`${ZOOM_API}${path}${qs}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${await token()}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(`Zoom ${path} failed (${res.status}) ${(json as { message?: string }).message ?? ""}`);
  return json;
}

async function pages<T>(path: string, query: Record<string, string>, key: string): Promise<T[]> {
  const all: T[] = [];
  let next = "";
  for (let i = 0; i < 30; i++) {
    const r = await zoom<Record<string, unknown> & { next_page_token?: string }>(path, { query: { page_size: "300", ...query, ...(next ? { next_page_token: next } : {}) } });
    all.push(...(((r[key] as T[]) ?? [])));
    next = r.next_page_token ?? "";
    if (!next) break;
  }
  return all;
}

const enc = (uuid: string) => (uuid.startsWith("/") || uuid.includes("//") ? encodeURIComponent(encodeURIComponent(uuid)) : encodeURIComponent(uuid));
const etDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(ms));

export type ZoomSession = { id: string; startsAt: number; ended: boolean; uuid?: string };

/** Every session: ended ones (past instances) and the upcoming ones, oldest first. */
export async function zoomSessions(): Promise<ZoomSession[]> {
  const [upcoming, past] = await Promise.all([
    zoom<{ occurrences?: { occurrence_id: string; start_time: string; status?: string }[] }>(`/webinars/${ZOOM_WEBINAR_ID}`),
    zoom<{ webinars?: { uuid: string; start_time: string }[] }>(`/past_webinars/${ZOOM_WEBINAR_ID}/instances`).catch(() => ({ webinars: [] })),
  ]);
  const byId = new Map<string, ZoomSession>();
  for (const o of upcoming.occurrences ?? []) {
    if (o.status && !["available", "started"].includes(o.status)) continue;
    byId.set(o.occurrence_id, { id: o.occurrence_id, startsAt: Date.parse(o.start_time), ended: false });
  }
  for (const p of past.webinars ?? []) {
    const startsAt = Date.parse(p.start_time);
    byId.set(String(startsAt), { id: String(startsAt), startsAt, ended: true, uuid: p.uuid });
  }
  return [...byId.values()].sort((a, b) => a.startsAt - b.startsAt);
}

export type ZoomRegistrant = {
  key: string;
  email: string;
  /** YYYY-MM-DD of the session. */
  sessionDate: string | null;
  stage: "Registered" | "No Show" | "Attended" | "Stayed Until Pitch";
  /** YYYY-MM-DD the person registered. */
  signupDate: string | null;
  paidSignup: boolean;
  /** Seconds into the session they first came into the live room; null if they never did. */
  enteredAt: number | null;
  /** Seconds into the session they last left it; null if they never came in. */
  leftAt: number | null;
};

/** True when the person was in the live room at the pitch minute. */
export function inRoomAt(r: { enteredAt: number | null; leftAt: number | null }, at: number): boolean {
  return r.enteredAt !== null && r.leftAt !== null && r.enteredAt <= at && r.leftAt > at;
}

type Reg = { id: string; email: string; create_time?: string };
type Part = { user_email?: string; join_time: string; leave_time: string; duration?: number };

/** Every registrant of every session. Attended = at least a minute in the room; a passed session without that is a no show. */
export async function getZoomRegistrants(today: string, pitchAtSeconds: number): Promise<ZoomRegistrant[]> {
  const sessions = await zoomSessions();
  const perSession = await Promise.all(
    sessions.map(async (s) => {
      const regs = await pages<Reg>(`/webinars/${ZOOM_WEBINAR_ID}/registrants`, { occurrence_id: s.id, status: "approved" }, "registrants").catch(() => [] as Reg[]);
      const parts = s.ended && s.uuid ? await pages<Part>(`/past_webinars/${enc(s.uuid)}/participants`, {}, "participants").catch(() => [] as Part[]) : [];
      return { s, regs, parts };
    }),
  );
  const out: ZoomRegistrant[] = [];
  for (const { s, regs, parts } of perSession) {
    const seen = new Map<string, { first: number; last: number; seconds: number }>();
    for (const p of parts) {
      const email = (p.user_email ?? "").trim().toLowerCase();
      if (!email) continue;
      const join = Date.parse(p.join_time), leave = Date.parse(p.leave_time);
      const cur = seen.get(email) ?? { first: join, last: leave, seconds: 0 };
      cur.first = Math.min(cur.first, join);
      cur.last = Math.max(cur.last, leave);
      cur.seconds += p.duration ?? Math.max(0, (leave - join) / 1000);
      seen.set(email, cur);
    }
    const sessionDate = etDay(s.startsAt);
    for (const r of regs) {
      const email = (r.email ?? "").trim().toLowerCase();
      if (!email || /^zz-test-/i.test(email)) continue;
      const hit = seen.get(email);
      const attended = !!hit && hit.seconds >= 60;
      const enteredAt = attended ? Math.max(0, Math.round((hit!.first - s.startsAt) / 1000)) : null;
      const leftAt = attended ? Math.max(0, Math.round((hit!.last - s.startsAt) / 1000)) : null;
      const stage: ZoomRegistrant["stage"] = attended
        ? inRoomAt({ enteredAt, leftAt }, pitchAtSeconds) ? "Stayed Until Pitch" : "Attended"
        : s.ended || sessionDate < today ? "No Show" : "Registered";
      out.push({
        key: `${r.id}:${s.id}`,
        email,
        sessionDate,
        signupDate: r.create_time ? etDay(Date.parse(r.create_time)) : null,
        paidSignup: false,
        enteredAt,
        leftAt,
        stage,
      });
    }
  }
  return out;
}

/** Registers someone for one session (its occurrence id). Zoom needs a phone number here. */
export async function zoomRegister(person: { firstName: string; lastName?: string; email: string; phone: string }, occurrenceId: string): Promise<void> {
  await zoom(`/webinars/${ZOOM_WEBINAR_ID}/registrants`, {
    method: "POST",
    query: { occurrence_ids: occurrenceId },
    body: { email: person.email, first_name: person.firstName, last_name: person.lastName || ".", phone: person.phone },
  });
}
