import { airtableListAll } from "@/lib/airtable/client";
import type { ReactivationOffer } from "@/lib/airtable/reactivation";
import { AARON_BASE_ID } from "@/lib/airtable/tables-aaron";
import { BRONSON_BASE_ID } from "@/lib/airtable/tables";
import { getContact, inBlockedStage, type GhlMessage } from "./ghl";

/**
 * Aaron (user, 2026-12-09): someone who already bought never gets another text.
 * The pipeline stage alone misses buyers (reps don't always move them), so any
 * one of these counts: a blocked stage, a row on the Affiliate PCN sales form,
 * or the team having texted them the sign-up / portal link.
 * Bronson (user, 2026-12-17) runs the same rules on his /mrr Base44 opt-ins.
 */
const BUYER_CHECKS: Partial<Record<ReactivationOffer, { baseId: string; table: string; emailField: string; phoneField: string | null; signupLink: RegExp }>> = {
  aaron: {
    baseId: AARON_BASE_ID,
    table: "tblFZy89IvQ6Dcsl0",
    emailField: "Lead Email",
    phoneField: "Phone number",
    signupLink: /base44\.affcon\.io|remotesaleshq\.io\/portal/i,
  },
  bronson: {
    baseId: BRONSON_BASE_ID,
    table: "tblXsKo89QNuRawBy", // Affiliate PCN (no phone field, email only)
    emailField: "lead email",
    phoneField: null,
    // Setter script sign-up links (ad-ventur.com/link, /wix), the affiliate link itself, and the member portal.
    signupLink: /base44\.affcon\.io|ad-ventur\.com\/(link|wix|portal)\b/i,
  },
};

const email = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const phone = (v: unknown) => {
  const digits = String(v ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
};

/** Offers that run Aaron's lead rules (24h start, buyer guard, ask-why on a no, rep mentions, Haiku replies). */
export const aaronRules = (offer: ReactivationOffer) => offer === "aaron" || offer === "bronson";

export async function alreadyBought(offer: ReactivationOffer, contactId: string, msgs: GhlMessage[]): Promise<boolean> {
  const check = BUYER_CHECKS[offer];
  if (!check) return false;
  if (msgs.some((m) => m.direction === "outbound" && check.signupLink.test(m.body ?? ""))) return true;
  if (await inBlockedStage(offer, contactId)) return true;
  const c = await getContact(offer, contactId);
  const mail = email(c.email);
  const number = phone(c.phone);
  const sales = await airtableListAll<Record<string, unknown>>(check.baseId, check.table);
  return sales.some(
    (r) =>
      (mail !== "" && email(r.fields[check.emailField]) === mail) ||
      (check.phoneField !== null && number !== "" && phone(r.fields[check.phoneField]) === number)
  );
}
