import { BRONSON_BASE_ID, getMasterclassRegistrants, type MasterclassRegistrantRow } from "@/lib/airtable/tables";
import { airtableListAll } from "@/lib/airtable/client";
import { getZoomRegistrants } from "@/lib/zoom";
import { PITCH_AT_SECONDS } from "@/lib/webinar-schedule";
import { staleWhileRevalidate } from "@/lib/swr-cache";

/** Masterclass Registrants: n8n writes each person's paid / organic Source here (GHL `masterclass paid` tag or campaign UTM). */
const REGISTRANTS_TABLE = "tblekAN7Ba1YCeEa9";
/** Masterclass Form UTMs: the site's own form saves the page's UTMs here by email. */
const FORM_UTMS_TABLE = "tblGjdl2NAwDtmfoY";

/**
 * Bronson's webinar registrants, read live from Zoom: session = the occurrence they
 * registered for, stages and the live room from the session's participants. Paid / organic:
 * paid if the person's form sign-up carried a campaign UTM or their GHL contact is tagged
 * `masterclass paid` (Airtable Source); paid wins.
 * Falls back to the Airtable rows if Zoom can't be reached.
 */
async function load(today: string): Promise<MasterclassRegistrantRow[]> {
  const [people, saved, form] = await Promise.all([
    getZoomRegistrants(today, PITCH_AT_SECONDS.bronson),
    airtableListAll<{ Email?: string; Source?: string }>(BRONSON_BASE_ID, REGISTRANTS_TABLE, { fields: ["Email", "Source"] }),
    airtableListAll<{ Email?: string; utm_campaign?: string }>(BRONSON_BASE_ID, FORM_UTMS_TABLE, { fields: ["Email", "utm_campaign"] }),
  ]);
  const norm = (e?: string) => (e ?? "").trim().toLowerCase();
  const paid = new Set(people.filter((p) => p.paidSignup).map((p) => p.email));
  for (const r of saved) if (r.fields.Source === "Paid" && r.fields.Email) paid.add(norm(r.fields.Email));
  for (const r of form) if ((r.fields.utm_campaign ?? "").trim() && r.fields.Email) paid.add(norm(r.fields.Email));
  return people.map((p) => ({
    id: p.key,
    sessionDate: p.sessionDate,
    signupDate: p.signupDate,
    email: p.email,
    source: paid.has(p.email) ? "Paid" : "Organic",
    stage: p.stage,
    enteredAt: p.enteredAt,
    leftAt: p.leftAt,
  }));
}

/** Re-read in the background once 5 minutes old, so no visitor waits on Zoom. */
export async function bronsonRegistrants(today: string): Promise<MasterclassRegistrantRow[]> {
  try {
    return await staleWhileRevalidate("bronson-zoom-registrants:v1", () => load(today), 300, 24 * 60 * 60);
  } catch (err) {
    console.error("Zoom (Bronson) unavailable, using Airtable registrants", err);
    return getMasterclassRegistrants();
  }
}
