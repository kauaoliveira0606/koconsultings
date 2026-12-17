import type { ReactivationOffer } from "@/lib/airtable/reactivation";
import { getReactivationRows, getReactivationSettings } from "@/lib/airtable/reactivation";
import { BRONSON_BASE_ID } from "@/lib/airtable/tables";
import { aaronRules, alreadyBought } from "./aaron-buyers";
import { beforeCutoff, generate, firstNameOf, inWindow, localTime, MODELS, rules, sendWindow, type RunReport } from "./engine";
import { ghl, ghlLocationId, getContact, history, pipelineLeads, GHL_OFFERS, type GhlContact, type GhlMessage } from "./ghl";

/**
 * Reactivation emails (user, 2026-12-17, Bronson): the opt-in has its own 10-day email sequence, so from day 10
 * after opt-in the engine emails every 3 days, for 60 days, from GoHighLevel. Each email is written for the lead.
 * Stops for good when they say stop (text or email), unsubscribe, or sign up. A lead who answers an email goes to
 * the team on Discord and gets no more automatic emails.
 */
const DAY = 86_400_000;
export const EMAIL_PLAN: Partial<Record<ReactivationOffer, { baseId: string; table: string; startDay: number; everyDays: number; forDays: number; from: string; footer: string }>> = {
  bronson: {
    baseId: BRONSON_BASE_ID,
    table: "tblN283JZPD7amsKl", // Reactivation Emails
    startDay: 10,
    everyDays: 3,
    forDays: 60,
    // Same sender GHL's own Bronson emails use (Mailgun).
    from: "Bronson's Team <Bronson@aidropshippingstore.com>",
    footer: "Don't want these emails? Just reply STOP.<br>Ecom MBA, 8843 Houston Rd, Eaton Rapids, MI",
  },
};

export const emailsOn = (offer: ReactivationOffer) => !!EMAIL_PLAN[offer];

const SMS_STOP = /^\s*(stop|unsubscribe|remove me|wrong number|cancel|quit|end)\b/i;
/** Start of an email reply only: the quoted footer below it says "reply STOP". */
const EMAIL_STOP = /^\s*(stop|unsubscribe|remove me|take me off|no more emails?)\b/i;
const isEmail = (m: GhlMessage) => m.messageType === "TYPE_EMAIL";
const isSms = (m: GhlMessage) => m.messageType === "TYPE_SMS" || m.messageType === "TYPE_CUSTOM_PROVIDER_SMS";

type Row = { id: string; fields: Record<string, unknown> };
const s = (v: unknown) => (typeof v === "string" ? v : "");

async function rows(offer: ReactivationOffer): Promise<Row[]> {
  const p = EMAIL_PLAN[offer]!;
  const out: Row[] = [];
  let offset = "";
  do {
    const res = await fetch(`https://api.airtable.com/v0/${p.baseId}/${p.table}?pageSize=100${offset ? `&offset=${offset}` : ""}`, {
      headers: { Authorization: `Bearer ${process.env.AIRTABLE_PAT}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Airtable emails read failed: ${await res.text()}`);
    const d = (await res.json()) as { records: Row[]; offset?: string };
    out.push(...d.records);
    offset = d.offset ?? "";
  } while (offset);
  return out;
}

export async function addRow(offer: ReactivationOffer, fields: Record<string, unknown>): Promise<void> {
  const p = EMAIL_PLAN[offer]!;
  const res = await fetch(`https://api.airtable.com/v0/${p.baseId}/${p.table}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.AIRTABLE_PAT}`, "Content-Type": "application/json" },
    body: JSON.stringify({ records: [{ fields }], typecast: true }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Airtable emails write failed: ${await res.text()}`);
}

const EMAIL_SCHEMA = {
  type: "object",
  properties: { subject: { type: "string" }, body: { type: "string" } },
  required: ["subject", "body"],
  additionalProperties: false,
};

export const emailSystem = (offer: ReactivationOffer) => `You write reactivation emails to a lead who signed up a while back and hasn't signed up for the AI tool yet. Follow these files exactly. They were written for texts: keep the same voice, facts and rules, just as a short email.

${rules(offer)}

Email rules:
- The goal is the same as the texts: a quick 5 to 10 minute setup call. Ask them to reply with a good time today or tomorrow (or text us back).
- 3 to 6 short lines, like a real person on the team typing from their phone. No headings, no bullet lists, no bold, no links, no images, no price, no em dashes.
- Open with their first name if you have it ("Hey Mike,"). Sign off "Bronson's team" on its own line.
- Each email takes a different angle from the earlier emails listed: a reminder of what they signed up for, how quick the setup is, that no experience is needed, that they'll need the AI tool regardless, that the program stays free while the partner covers it, a plain check-in. Never repeat an earlier subject or opening line.
- Don't contradict their texts: if they already said something (at work, busy, a question), take it into account.
- Subject: casual, 2 to 6 words, lowercase is fine, no clickbait, no emojis.

Return JSON: {"subject": "...", "body": "..."} with the body as plain text, a blank line between paragraphs.`;

export function toHtml(body: string, footer: string): string {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const paras = body
    .trim()
    .split(/\n\s*\n/)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#000">${paras}<p style="font-size:12px;color:#000;margin-top:24px">${footer}</p></div>`;
}

export async function sendEmail(offer: ReactivationOffer, contactId: string, subject: string, html: string): Promise<void> {
  await ghl(offer, "/conversations/messages", {
    method: "POST",
    body: { type: "Email", contactId, subject, html, emailFrom: EMAIL_PLAN[offer]!.from },
  });
}

const emailBlocked = (c: GhlContact & { dndSettings?: { Email?: { status?: string } } }) =>
  Boolean(c.dnd) || c.dndSettings?.Email?.status === "active" || c.dndSettings?.Email?.status === "permanent";

async function postToTeam(offer: ReactivationOffer, c: GhlContact, text: string): Promise<void> {
  const webhook = process.env[GHL_OFFERS[offer].bookedWebhookEnv];
  if (!webhook) return;
  const res = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: `📧 **Reactivation email reply**\n**${c.contactName || c.firstName || "Lead"}** ${c.email ?? ""} ${c.phone ?? ""}\n> ${text.replace(/\s+/g, " ").slice(0, 600)}\nNo more automatic emails to them. Answer them in GHL.\nhttps://app.gohighlevel.com/v2/location/${ghlLocationId(offer)}/contacts/detail/${c.id}`,
    }),
  });
  if (!res.ok) console.error("email reply Discord alert failed", res.status, await res.text());
}

/** One run: stop or flag anyone who answered an email, then send the emails that are due. */
export async function runEmails(offer: ReactivationOffer, deadline: number, report: RunReport & { emails?: number }): Promise<void> {
  const plan = EMAIL_PLAN[offer];
  if (!plan) return;
  const settings = await getReactivationSettings(offer);
  if (!settings.engineOn) return;
  const all = await rows(offer);
  const byContact = new Map<string, Row[]>();
  for (const r of all) {
    const id = s(r.fields["GHL Contact ID"]);
    byContact.set(id, [...(byContact.get(id) ?? []), r]);
  }
  const done = (id: string) => (byContact.get(id) ?? []).some((r) => r.fields.Status === "replied" || r.fields.Status === "opted out");

  // 1. Answers to our emails (newest email threads first): a stop ends the emails, anything else goes to the team.
  const { conversations } = await ghl<{ conversations: { contactId: string; lastMessageDate: number; lastMessageDirection?: string }[] }>(
    offer,
    `/conversations/search?locationId=${ghlLocationId(offer)}&lastMessageType=TYPE_EMAIL&sortBy=last_message_date&sort=desc&limit=50`
  );
  for (const conv of conversations) {
    const sent = (byContact.get(conv.contactId) ?? []).filter((r) => r.fields.Status === "sent");
    if (!sent.length || done(conv.contactId) || conv.lastMessageDirection !== "inbound") continue;
    const firstSent = sent.map((r) => s(r.fields["Sent At"])).sort()[0];
    const msgs = await history(offer, conv.contactId);
    const answer = msgs.filter((m) => isEmail(m) && m.direction === "inbound" && m.dateAdded > firstSent).pop();
    if (!answer) continue;
    const c = await getContact(offer, conv.contactId);
    const stop = EMAIL_STOP.test(answer.body ?? "");
    if (!stop) await postToTeam(offer, c, answer.body ?? "(no text)");
    await addRow(offer, { Name: c.contactName || c.email || c.id, "GHL Contact ID": c.id, Email: c.email ?? null, Status: stop ? "opted out" : "replied", Note: answer.body ?? "", "Sent At": answer.dateAdded });
    byContact.set(c.id, [...(byContact.get(c.id) ?? []), { id: "", fields: { Status: stop ? "opted out" : "replied" } }]);
  }

  // 2. Emails due: day 10 to day 70 after opt-in, 3 days apart.
  for await (const { contactId, createdAt } of pipelineLeads(offer)) {
    if (Date.now() > deadline) return;
    if (beforeCutoff(offer, createdAt)) return; // newest first
    const age = Date.now() - Date.parse(createdAt);
    if (age < plan.startDay * DAY || age > (plan.startDay + plan.forDays) * DAY) continue;
    if (done(contactId)) continue;
    const sent = (byContact.get(contactId) ?? []).filter((r) => r.fields.Status === "sent").sort((a, b) => s(a.fields["Sent At"]).localeCompare(s(b.fields["Sent At"])));
    // A failed send waits its turn too, so it isn't retried (and rewritten) every run.
    const tried = (byContact.get(contactId) ?? []).filter((r) => r.fields.Status === "sent" || r.fields.Status === "failed").map((r) => s(r.fields["Sent At"])).sort();
    const last = tried[tried.length - 1];
    if (last && Date.now() - Date.parse(last) < plan.everyDays * DAY - 2 * 3_600_000) continue;

    const c = await getContact(offer, contactId);
    const skip = (why: string) => (report.skipped[`email: ${why}`] = (report.skipped[`email: ${why}`] ?? 0) + 1);
    if (!c.email) { skip("no email"); continue; }
    if (emailBlocked(c)) { skip("unsubscribed / DND"); continue; }
    const tz = sendWindow(offer, c)?.timeZone ?? c.timezone ?? "America/New_York";
    if (!inWindow({ timeZone: tz, from: 9, to: 20 })) continue;
    const msgs = await history(offer, contactId);
    if (msgs.some((m) => m.direction === "inbound" && isSms(m) && SMS_STOP.test(m.body ?? ""))) { skip("said STOP by text"); continue; }
    if (aaronRules(offer) && (await alreadyBought(offer, contactId, msgs))) { skip("already signed up"); continue; }
    const optedOutLead = await getReactivationRows(offer, "leads", `AND({GHL Contact ID}='${contactId}',{Status}='Opted out')`);
    if (optedOutLead.length) { skip("opted out of texts"); continue; }

    const n = sent.length + 1;
    const texts = msgs.filter(isSms).slice(-10).map((m) => `${m.direction === "inbound" ? "Lead" : "Us"}: ${m.body ?? ""}`).join("\n");
    const out = await generate(offer, {
      model: MODELS.firstText,
      system: emailSystem(offer),
      prompt: `Lead first name: ${firstNameOf(c) ?? "(unknown, don't use a name)"}
Signed up: ${Math.floor(age / DAY)} days ago
Their local time now: ${localTime(tz)}
This is email #${n}.
Earlier emails we sent (subject: first line):
${sent.map((r) => `- ${s(r.fields.Subject)}: ${s(r.fields.Body).split("\n")[0]}`).join("\n") || "(none)"}
Recent texts with them, oldest first:
${texts || "(none)"}

Write the email.`,
      purpose: "email",
      contactId,
      touch: n,
      schema: EMAIL_SCHEMA,
    });
    let email: { subject: string; body: string } | null = null;
    try { email = out ? JSON.parse(out) : null; } catch { email = null; }
    if (!email?.subject?.trim() || !email.body?.trim()) { skip("no email written"); continue; }
    const row = { Name: c.contactName || c.email, "GHL Contact ID": contactId, Email: c.email, Number: n, Subject: email.subject.trim(), Body: email.body.trim(), "Sent At": new Date().toISOString() };
    try {
      await sendEmail(offer, contactId, row.Subject, toHtml(row.Body, plan.footer));
      await addRow(offer, { ...row, Status: "sent" });
      report.emails = (report.emails ?? 0) + 1;
    } catch (e) {
      await addRow(offer, { ...row, Status: "failed", Note: e instanceof Error ? e.message : String(e) });
      skip("send failed");
    }
  }
}
