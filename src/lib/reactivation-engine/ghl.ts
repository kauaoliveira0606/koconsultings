import type { ReactivationOffer } from "@/lib/airtable/reactivation";

/**
 * Each offer's GoHighLevel for the reactivation engine: the pipeline its
 * leads come from, their message history, and sending texts from the
 * location's number.
 */

const GHL_API = "https://services.leadconnectorhq.com";

type GhlOffer = {
  envPrefix: string;
  /** Where cold leads come from. */
  pipeline: string;
  /** A contact in any of these stages, in any pipeline, is never texted. */
  blockedStages: Set<string>;
  /** A contact with any opportunity in these pipelines is never texted. */
  blockedPipelines: Set<string>;
  /** Another engine answers contacts in these stages, so this one stays quiet on their replies. */
  deferStages: Set<string>;
  /** Stages texted / booked leads move to in `pipeline`; null leaves the stage alone. */
  textedStage: string | null;
  readyStage: string | null;
  /** Where a lead goes in `pipeline` when a text to them fails; null leaves the stage alone. */
  failedStage: string | null;
  /** Discord webhook env var for booked leads. */
  bookedWebhookEnv: string;
  /** Extra line on the Discord alert so the team knows what the lead is for. */
  bookedContext: string | null;
  /** Masterclass engines: Discord webhook env var and role to tag when a lead wants a sales call. */
  setterWebhookEnv?: string;
  setterRole?: string;
  /** GHL conversation provider id of Roezan, the texting app the WebinarJam sequence goes out through. */
  roezanProvider?: string;
};

/** Main Masterclass pipeline. Every registrant is here again since 2026-11-09 (the per-date pipelines were removed). */
export const MASTERCLASS_PIPELINE = "uxzG8oq8bMtG6hCWVFyl";
export const BRONSON_MASTERCLASS_OPT_IN_STAGE = "7fbdacd6-0930-4193-a091-81186e9db7e8";
export const BRONSON_MASTERCLASS_NO_SHOW_STAGE = "9ebcbed0-34e7-4d7d-907a-6a544bcf1956";
export const BRONSON_MASTERCLASS_SHOWED_STAGES = [
  "6e5cd6e4-daee-481f-8e2a-ae3597be3d62", // Masterclass Attended
  "38882947-8546-4f01-8bb6-dd5d3a4211d8", // Masterclass Stayed Until Pitch
];
/** Bought the $27 upgrade. */
export const MASTERCLASS_VIP_STAGE = "e7de3f9c-93bd-4be7-a194-4e091450173a";

/** Aval's masterclass lives in the GHL "Webinar Pipeline"; the team moves people on after each session. */
export const AVAL_WEBINAR_PIPELINE = "DpGAY4D85Qs0Q45cyXGn";
export const AVAL_MASTERCLASS_REGISTRANTS_STAGE = "8d81e5c6-f537-42aa-91d5-09ec6ea2815e";
export const AVAL_MASTERCLASS_NO_SHOW_STAGE = "7be6deac-5345-4f15-addc-0b0f4db802a2";
export const AVAL_MASTERCLASS_SHOWED_STAGES = [
  "f378fba3-c690-4f5e-a913-e773d14cc087", // Masterclass attendees
  "22894379-3daf-4026-ae8a-2d23d1e90f38", // Masterclass stayed until pitch
];

export const GHL_OFFERS: Record<ReactivationOffer, GhlOffer> = {
  aval: {
    envPrefix: "GHL_AVAL",
    pipeline: "1YUUtFeSnGtc3u94exjP", // Base44
    // User, 2026-10-28: the only Base44 stages the engine may not text.
    blockedStages: new Set([
      "1831ed07-0869-4316-9ede-050df354194c", // Base44 Purchase
      "eb1b63a2-90ad-4de3-a85b-b97132c57b05", // Base44 -> Booked
      "202b456f-fc28-4101-9374-45d0a511919b", // High Ticket Applicant
      "54616683-f220-4ed6-9eef-1380230c8868", // Closed High Ticket
      "a007b9d8-c3b9-485d-a48d-29db6559a937", // Booked call
      // Registered for the upcoming masterclass: the show-rate engine has them (same as Bronson).
      AVAL_MASTERCLASS_REGISTRANTS_STAGE,
    ]),
    blockedPipelines: new Set(),
    deferStages: new Set([AVAL_MASTERCLASS_REGISTRANTS_STAGE]),
    // Added 2026-10-28 right after "Base44 Opt in", named "Reactivation Attempt".
    textedStage: "f6897d1a-12aa-4d78-a350-6e7b8299afab",
    // Added 2026-10-28 right after "Reactivation Attempt": the lead gave us a call time.
    readyStage: "75477154-b0bc-4166-83d2-1a1df8738288",
    failedStage: null,
    bookedWebhookEnv: "DISCORD_AVAL_REACTIVATION_WEBHOOK",
    bookedContext: null,
  },
  // Aaron (Remote Sales HQ): the Base44 pipeline's old free kit opt-ins. No stage moves (tags + note only).
  aaron: {
    envPrefix: "GHL_AARON",
    pipeline: "w7cM5INXeZzlkEmxACiU", // Base44
    blockedStages: new Set([
      "67b2c83a-1e35-4729-94ff-fb9f98b2045b", // Base44 Closed (already in the AI tool)
      "95c90ce7-f198-44b6-a5b2-dfae70b84a5e", // Booked: Self (Needs Triage)
      "133d3a19-71e7-4a04-bffd-73f9dd952342", // Booked: Game Plan (Outbound)
      "ec267191-44b5-411a-9898-803f529b6e2f", // Canceled / No Show
      "fa0fbb08-7f2b-46e5-8f12-47de7a5dfa8a", // Closed High Ticket
    ]),
    blockedPipelines: new Set(),
    deferStages: new Set(),
    textedStage: null,
    readyStage: null,
    failedStage: null,
    // User, 2026-12-01: booked alerts go to Aaron's main chat.
    bookedWebhookEnv: "DISCORD_AARON_CHAT_WEBHOOK",
    bookedContext: "Old free remote sales placement kit opt-in: get them set up with the kit and the AI tool on a 5-10 min call. Setup only, no high ticket pitch.",
  },
  bronson: {
    envPrefix: "GHL_BRONSON",
    // Affiliate: the /mrr Base44 opt-ins land here. User, 2026-12-17: only opt-ins from 2026-12-15 on (OPT_IN_SINCE in engine.ts).
    pipeline: "fV02CzJidh5FBHJ4HFoM",
    // User, 2026-10-28: Affiliate stages that don't need reactivating.
    blockedStages: new Set([
      "0ad0cb36-eb34-4a14-b119-bf95d15b6016", // Affiliate Closed
      "deb3ae52-df38-459d-9f50-970e8d69d772", // Applied for HT
      "2ffa8859-78b2-4db2-a2a3-6fc7fcf91797", // Booked High Ticket
      "12328bd9-d806-4e7f-b363-09fff85047e7", // No show High Ticket
      "8ac6e9c1-ed97-4621-9f6f-c70e04ab47c7", // Cancelled
      "10ecabaa-b220-4f21-bd23-f87db83ef25e", // No Close High Ticket
      "0e518f40-87ad-4d71-8e2a-31105082bccb", // Closed High Ticket
      "c755a89e-03b2-4ebb-83cc-2b712545314f", // Trash
      "8de41b99-da24-4b0f-9f78-f6e512569a34", // Dead Lead
      // BUILD.md "not a buyer": high ticket closes from the masterclass too.
      "cf87fbab-3d9e-41a7-8609-94d377439a70", // Masterclass: HIGH TICKET CLOSED
      // $27 buyers. Registered for the upcoming masterclass: the show-rate engine has them.
      MASTERCLASS_VIP_STAGE,
      BRONSON_MASTERCLASS_OPT_IN_STAGE,
    ]),
    // Paying clients being onboarded and checked in on.
    blockedPipelines: new Set(["uzqhkJTeAUvgDg4Rh5Br"]), // Fulfillment
    deferStages: new Set([MASTERCLASS_VIP_STAGE, BRONSON_MASTERCLASS_OPT_IN_STAGE]),
    textedStage: null,
    readyStage: null,
    // User, 2026-10-28: a number we can't text goes to the dead pile. Trash is blocked above.
    failedStage: "c755a89e-03b2-4ebb-83cc-2b712545314f", // Trash
    bookedWebhookEnv: "DISCORD_BRONSON_REACTIVATION_WEBHOOK",
    // User, 2026-12-17: booked + rep-mention alerts go to the new reactivation channel (webhook in discord_bronson.env).
    bookedContext: "MRR (Base44) opt-in from ad-ventur.com/mrr: get them set up with the free program and the AI tool on a 5-10 min call. Setup only, no high ticket pitch.",
  },
  // Show-rate engine: answers masterclass registrants, never books or moves stages.
  bronsonMasterclass: {
    envPrefix: "GHL_BRONSON",
    pipeline: MASTERCLASS_PIPELINE,
    blockedStages: new Set(),
    blockedPipelines: new Set(),
    deferStages: new Set(),
    textedStage: null,
    readyStage: null,
    failedStage: null,
    bookedWebhookEnv: "",
    bookedContext: null,
    setterWebhookEnv: "DISCORD_BRONSON_SETTER_WEBHOOK", // #sales-chat
    setterRole: "1504565214249746643", // Setter
    roezanProvider: "67b650b3b164ecabc4a8c8bf",
  },
  avalMasterclass: {
    envPrefix: "GHL_AVAL",
    pipeline: AVAL_WEBINAR_PIPELINE,
    blockedStages: new Set(),
    blockedPipelines: new Set(),
    deferStages: new Set(),
    textedStage: null,
    readyStage: null,
    failedStage: null,
    bookedWebhookEnv: "",
    bookedContext: null,
    // User, 2026-11-06: Aval setters' channel; no role to tag yet.
    setterWebhookEnv: "DISCORD_AVAL_SETTER_WEBHOOK",
    // Aval's own Roezan account (same GHL app id as Bronson's, separate account per location).
    roezanProvider: "67b650b3b164ecabc4a8c8bf",
  },
};

/** The location's GHL team users (role "user": setters and closers, not admins), id -> first name. */
export async function ghlTeam(offer: ReactivationOffer): Promise<Record<string, string>> {
  const { users } = await ghl<{ users: { id: string; firstName?: string; roles?: { role?: string } }[] }>(offer, `/users/?locationId=${env(offer).locationId}`);
  return Object.fromEntries(users.filter((u) => u.roles?.role === "user" && u.firstName).map((u) => [u.id, u.firstName!.trim()]));
}

function env(offer: ReactivationOffer) {
  const prefix = GHL_OFFERS[offer].envPrefix;
  const pat = process.env[`${prefix}_PIT`];
  const locationId = process.env[`${prefix}_LOCATION_ID`];
  if (!pat || !locationId) throw new Error(`Missing ${prefix}_PIT or ${prefix}_LOCATION_ID`);
  return { pat, locationId };
}

/** The offer's GHL location id (for links and location-wide searches). */
export const ghlLocationId = (offer: ReactivationOffer) => env(offer).locationId;

export async function ghl<T>(offer: ReactivationOffer, path: string, init?: { method: string; body: unknown }): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${GHL_API}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${env(offer).pat}`,
        Version: "2021-07-28",
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: init ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    // GHL allows about 100 requests per 10 seconds.
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    if (!res.ok) throw new Error(`GHL ${path.split("?")[0]} failed (${res.status}): ${await res.text()}`);
    return (await res.json()) as T;
  }
}

export type GhlContact = {
  id: string;
  firstName?: string;
  lastName?: string;
  contactName?: string;
  email?: string;
  phone?: string;
  timezone?: string;
  /** GHL user id of the lead's owner (their setter). */
  assignedTo?: string;
  dnd?: boolean;
  /** Per-channel DND. GHL turns SMS on by itself after carrier errors (dead number, landline). */
  dndSettings?: { SMS?: { status?: string; message?: string } };
  customFields?: { id: string; value?: unknown }[];
  dateAdded: string;
};

/** GHL contact field "Zoom Join Link": the lead's personal Zoom webinar link, saved when they registered. */
const ZOOM_JOIN_LINK_FIELD = "iq4PwMlyBtFKXVLB4MxZ";
export const zoomLinkOf = (c: GhlContact): string => {
  const v = c.customFields?.find((f) => f.id === ZOOM_JOIN_LINK_FIELD)?.value;
  return typeof v === "string" && /^https:\/\/[a-z0-9.-]*zoom\.us\/w\//i.test(v.trim()) ? v.trim() : "";
};

/** Full DND or SMS-only DND: GHL refuses to text either. */
export const smsBlocked = (c: GhlContact) => Boolean(c.dnd) || c.dndSettings?.SMS?.status === "active" || c.dndSettings?.SMS?.status === "permanent";

/** GHL set SMS DND for a carrier error (landline, dead number) or a STOP. Those are never cleared or texted. */
export const smsCarrierBlocked = (c: GhlContact) => /TWILIO_ERROR_CODE|STOP_KEYWORD/.test(c.dndSettings?.SMS?.message ?? "");

/** Clears the contact's SMS DND so GHL will send. */
export async function clearSmsDnd(offer: ReactivationOffer, contactId: string): Promise<void> {
  await ghl(offer, `/contacts/${contactId}`, { method: "PUT", body: { dnd: false, dndSettings: { SMS: { status: "inactive", message: "", code: "" } } } });
}

export type GhlMessage = {
  id: string;
  dateAdded: string;
  messageType: string;
  direction: "inbound" | "outbound";
  body?: string;
  error?: string;
  /** Set when a person on the team sent it (with source "app"); workflows can carry one too. */
  userId?: string;
  source?: string;
  /** Calls carry their length here. */
  meta?: { call?: { duration?: number; status?: string } };
};

/**
 * A carrier said this number can never get texts: invalid, not mobile (landline), or doesn't exist.
 * User, 2026-10-30: never text those again. 30003 (unreachable) isn't here because a phone that's off gets it too.
 */
export const deadNumber = (msgs: GhlMessage[]) => msgs.some((m) => /^Error (21211|21614|21635|30005|30006)\b/.test(m.error ?? ""));

/** The offer's pipeline leads, newest opportunity first. */
export async function* pipelineLeads(
  offer: ReactivationOffer
): AsyncGenerator<{ contactId: string; createdAt: string; contact?: { phone?: string } }> {
  const { locationId } = env(offer);
  let path: string | undefined = `/opportunities/search?location_id=${locationId}&pipeline_id=${GHL_OFFERS[offer].pipeline}&limit=100`;
  while (path) {
    const page: {
      opportunities: { contactId: string; createdAt: string; contact?: { phone?: string } }[];
      meta: { nextPageUrl?: string };
    } = await ghl(offer, path);
    yield* page.opportunities;
    path = page.meta.nextPageUrl?.replace(GHL_API, "");
  }
}

export async function getContact(offer: ReactivationOffer, contactId: string): Promise<GhlContact> {
  return (await ghl<{ contact: GhlContact }>(offer, `/contacts/${contactId}`)).contact;
}

export type GhlOpportunity = {
  id: string;
  contactId: string;
  pipelineStageId: string;
  createdAt: string;
  lastStageChangeAt?: string;
  contact?: { name?: string; email?: string; phone?: string; tags?: string[] };
};

/** Every opportunity in the offer's pipeline (or one stage of it), newest first. */
export async function* pipelineOpportunities(offer: ReactivationOffer, stageId?: string, pipelineId?: string): AsyncGenerator<GhlOpportunity> {
  const { locationId } = env(offer);
  const stage = stageId ? `&pipeline_stage_id=${stageId}` : "";
  let path: string | undefined = `/opportunities/search?location_id=${locationId}&pipeline_id=${pipelineId ?? GHL_OFFERS[offer].pipeline}${stage}&limit=100`;
  while (path) {
    const page: { opportunities: GhlOpportunity[]; meta: { nextPageUrl?: string } } = await ghl(offer, path);
    yield* page.opportunities;
    path = page.opportunities.length ? page.meta.nextPageUrl?.replace(GHL_API, "") : undefined;
  }
}

/** True when another engine owns this contact's replies (see deferStages). */
export async function deferReply(offer: ReactivationOffer, contactId: string): Promise<boolean> {
  const stages = GHL_OFFERS[offer].deferStages;
  if (!stages.size) return false;
  const { opportunities } = await ghl<{ opportunities: { pipelineStageId: string }[] }>(
    offer,
    `/opportunities/search?location_id=${env(offer).locationId}&contact_id=${contactId}`
  );
  return opportunities.some((o) => stages.has(o.pipelineStageId));
}

/** True when any of this contact's opportunities sits in a blocked stage or pipeline. */
export async function inBlockedStage(offer: ReactivationOffer, contactId: string): Promise<boolean> {
  const { opportunities } = await ghl<{ opportunities: { pipelineId: string; pipelineStageId: string }[] }>(
    offer,
    `/opportunities/search?location_id=${env(offer).locationId}&contact_id=${contactId}`
  );
  const o = GHL_OFFERS[offer];
  return opportunities.some((x) => o.blockedStages.has(x.pipelineStageId) || o.blockedPipelines.has(x.pipelineId));
}

/** Every message in every conversation this contact has, oldest first. */
export async function history(offer: ReactivationOffer, contactId: string): Promise<GhlMessage[]> {
  const { conversations } = await ghl<{ conversations: { id: string }[] }>(
    offer,
    `/conversations/search?locationId=${env(offer).locationId}&contactId=${contactId}`
  );
  const all: GhlMessage[] = [];
  for (const c of conversations) {
    const { messages } = await ghl<{ messages: { messages: GhlMessage[] } }>(offer, `/conversations/${c.id}/messages?limit=100`);
    all.push(...messages.messages);
  }
  return all.sort((a, b) => a.dateAdded.localeCompare(b.dateAdded));
}

/** Conversations with the newest activity first, to spot replies. */
export async function recentConversations(offer: ReactivationOffer): Promise<{ contactId: string; lastMessageDate: number; lastMessageDirection?: string }[]> {
  const { conversations } = await ghl<{
    conversations: { contactId: string; lastMessageDate: number; lastMessageDirection?: string }[];
  }>(offer, `/conversations/search?locationId=${env(offer).locationId}&sortBy=last_message_date&sort=desc&limit=100`);
  return conversations;
}

/** GHL's daily SMS limit was hit: nothing goes out from this account until `until` (user, 2026-10-30: pause the engines). */
export class SmsLimitError extends Error {
  constructor(readonly until: number) {
    super(`GHL SMS limit reached, paused until ${new Date(until).toISOString()}`);
  }
}

/** When sending resumes, from GHL's "...sending limit of 750 for the day. You can start sending message after 2026-10-29 18:49 America/New_York." */
export function smsLimitUntil(error: string | undefined, now = Date.now()): number | null {
  if (!error || !/reached your SMS sending limit/i.test(error)) return null;
  const m = error.match(/after (\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) (\S+?)\.?\s*$/);
  if (!m) return now + 86_400_000;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const at = (timeZone: string) => new Date(new Date(guess).toLocaleString("en-US", { timeZone })).getTime();
  try {
    return guess + (at("UTC") - at(m[6]));
  } catch {
    return now + 86_400_000;
  }
}

/** How Roezan's texts show up in GHL threads, both ways. */
export const ROEZAN_SMS = "TYPE_CUSTOM_PROVIDER_SMS";

/** Which number a text goes out from: the GHL phone number, or Roezan's (the line the lead texted). */
export type Line = "ghl" | "roezan";

/** The line to answer on: the one their newest text came in on (user, 2026-11-04: answer Roezan replies through Roezan). */
export function replyLine(offer: ReactivationOffer, fresh: GhlMessage[]): Line | null {
  if (fresh[fresh.length - 1]?.messageType !== ROEZAN_SMS) return "ghl";
  return GHL_OFFERS[offer].roezanProvider ? "roezan" : null;
}

export async function sendSms(offer: ReactivationOffer, contactId: string, message: string, line: Line = "ghl"): Promise<void> {
  const conversationProviderId = GHL_OFFERS[offer].roezanProvider;
  if (line === "roezan") {
    if (!conversationProviderId) throw new Error(`${offer} has no Roezan line`);
    await ghl(offer, "/conversations/messages", { method: "POST", body: { type: "Custom", contactId, message, conversationProviderId } });
    return;
  }
  const { messageId } = await ghl<{ messageId?: string }>(offer, "/conversations/messages", { method: "POST", body: { type: "SMS", contactId, message } });
  if (!messageId) return;
  // GHL accepts the send and fails it about a second later, so the POST alone says nothing about the limit.
  await new Promise((r) => setTimeout(r, 2000));
  const sent = await ghl<{ message?: { error?: string } }>(offer, `/conversations/messages/${messageId}`).catch(() => null);
  const until = smsLimitUntil(sent?.message?.error);
  if (until) throw new SmsLimitError(until);
}

/**
 * Every texted lead gets the "reactivation" tag (and, where the offer has
 * one, its opportunity moves to the texted stage) so the team can follow
 * them in GHL.
 */
export async function markTexted(offer: ReactivationOffer, contactId: string): Promise<void> {
  await ghl(offer, `/contacts/${contactId}/tags`, { method: "POST", body: { tags: ["reactivation"] } });
  const stage = GHL_OFFERS[offer].textedStage;
  if (stage) await moveInPipeline(offer, contactId, stage);
}

/** A text to this lead failed: move them to the offer's failed stage, if it has one. */
export async function markFailed(offer: ReactivationOffer, contactId: string): Promise<boolean> {
  const stage = GHL_OFFERS[offer].failedStage;
  if (!stage) return false;
  await moveInPipeline(offer, contactId, stage);
  return true;
}

async function moveInPipeline(offer: ReactivationOffer, contactId: string, stageId: string): Promise<void> {
  const pipeline = GHL_OFFERS[offer].pipeline;
  const { opportunities } = await ghl<{ opportunities: { id: string; pipelineId: string }[] }>(
    offer,
    `/opportunities/search?location_id=${env(offer).locationId}&contact_id=${contactId}&pipeline_id=${pipeline}`
  );
  for (const o of opportunities.filter((o) => o.pipelineId === pipeline)) {
    await ghl(offer, `/opportunities/${o.id}`, { method: "PUT", body: { pipelineId: pipeline, pipelineStageId: stageId } });
  }
}

/** How a booked lead reaches the team: ready stage (if any), tag, a note and a Discord post. */
export async function flagBooked(offer: ReactivationOffer, c: GhlContact, bookedFor: string): Promise<void> {
  const stage = GHL_OFFERS[offer].readyStage;
  if (stage) await moveInPipeline(offer, c.id, stage);
  await ghl(offer, `/contacts/${c.id}/tags`, { method: "POST", body: { tags: ["reactivation booked"] } });
  await ghl(offer, `/contacts/${c.id}/notes`, {
    method: "POST",
    body: { body: `Reactivation engine booked a call by text: ${bookedFor}. Call them at that time.` },
  });
  const { bookedWebhookEnv, bookedContext } = GHL_OFFERS[offer];
  const webhook = process.env[bookedWebhookEnv];
  if (!webhook) return;
  const res = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: `📞 **Reactivation booked a call**\n${bookedContext ? `${bookedContext}\n` : ""}**${c.contactName || c.firstName || "Lead"}** ${c.phone ?? ""}\nCall them: **${bookedFor}**\nhttps://app.gohighlevel.com/v2/location/${env(offer).locationId}/contacts/detail/${c.id}`,
    }),
  });
  if (!res.ok) console.error("reactivation Discord alert failed", res.status, await res.text());
}

/** User, 2026-12-11: a lead says they already talk to a specific rep: tell the reps on Discord (and leave a note). */
export async function flagRepMention(offer: ReactivationOffer, c: GhlContact, rep: string, text: string): Promise<void> {
  await ghl(offer, `/contacts/${c.id}/notes`, {
    method: "POST",
    body: { body: `Reactivation engine: lead says they already talked to ${rep}. Their text: "${text}"` },
  });
  const webhook = process.env[GHL_OFFERS[offer].bookedWebhookEnv];
  if (!webhook) return;
  const res = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: `💬 **Reactivation lead mentioned ${rep}**\n**${c.contactName || c.firstName || "Lead"}** ${c.phone ?? ""}\n> ${text.replace(/\n/g, " ")}\nhttps://app.gohighlevel.com/v2/location/${env(offer).locationId}/contacts/detail/${c.id}`,
    }),
  });
  if (!res.ok) console.error("rep mention Discord alert failed", res.status, await res.text());
}

/** User, 2026-11-03: a lead asking about a 1-on-1 or sales call goes to a setter (tag, note, Discord ping); the engine doesn't answer it. */
export async function flagSalesCall(offer: ReactivationOffer, c: GhlContact, ask: string, text: string): Promise<void> {
  await ghl(offer, `/contacts/${c.id}/tags`, { method: "POST", body: { tags: ["sales call request"] } });
  await ghl(offer, `/contacts/${c.id}/notes`, {
    method: "POST",
    body: { body: `Masterclass engine: wants a sales call, setter to follow up. ${ask}\nTheir text: "${text}"` },
  });
  const { setterWebhookEnv, setterRole } = GHL_OFFERS[offer];
  const webhook = setterWebhookEnv ? process.env[setterWebhookEnv] : undefined;
  if (!webhook) {
    console.error("sales call request: no setter webhook set", offer, c.id);
    return;
  }
  const res = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: `${setterRole ? `<@&${setterRole}> ` : ""}📞 **Wants a sales call** (texted the masterclass line, engine didn't answer)\n**${c.contactName || c.firstName || "Lead"}** ${c.phone ?? ""}\n${ask ? `${ask}\n` : ""}> ${text.replace(/\n/g, " ")}\nhttps://app.gohighlevel.com/v2/location/${env(offer).locationId}/contacts/detail/${c.id}`,
      allowed_mentions: { roles: setterRole ? [setterRole] : [] },
    }),
  });
  if (!res.ok) console.error("sales call Discord alert failed", res.status, await res.text());
}

/**
 * A reply the masterclass engine held for a person (kit rule: low confidence, uncertainty or a blocked draft).
 * GHL note plus a post in the setter channel, no role ping. The lead is on Human Hold until someone clears it in Airtable.
 */
export async function flagReview(offer: ReactivationOffer, c: GhlContact, reason: string, text: string): Promise<void> {
  await ghl(offer, `/contacts/${c.id}/notes`, {
    method: "POST",
    body: { body: `Masterclass engine: reply held for a person, no text sent. ${reason}\nTheir text: "${text}"\nAnswer them, then clear Human Hold in Airtable to hand the lead back.` },
  });
  const webhook = GHL_OFFERS[offer].setterWebhookEnv ? process.env[GHL_OFFERS[offer].setterWebhookEnv!] : undefined;
  if (!webhook) return;
  const res = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: `🙋 **Masterclass reply needs a person** (engine held it, nothing sent)\n**${c.contactName || c.firstName || "Lead"}** ${c.phone ?? ""}\n${reason}\n> ${text.replace(/\n/g, " ").slice(0, 500)}\nhttps://app.gohighlevel.com/v2/location/${env(offer).locationId}/contacts/detail/${c.id}`,
      allowed_mentions: { parse: [] },
    }),
  });
  if (!res.ok) console.error("review Discord alert failed", res.status, await res.text());
}
