import { airtableListAll } from "@/lib/airtable/client";
import { AARON_BASE_ID } from "@/lib/airtable/tables-aaron";
import { getContact, inBlockedStage, type GhlMessage } from "./ghl";

/**
 * Aaron (user, 2026-12-09): someone who already bought never gets another text.
 * The pipeline stage alone misses buyers (reps don't always move them), so any
 * one of these counts: a blocked stage, a row on the Affiliate PCN sales form,
 * or the team having texted them the sign-up / portal link.
 */
const AFFILIATE_PCN_TABLE = "tblFZy89IvQ6Dcsl0";
const SIGNUP_LINK = /base44\.affcon\.io|remotesaleshq\.io\/portal/i;

const email = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const phone = (v: unknown) => {
  const digits = String(v ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
};

export async function aaronAlreadyBought(contactId: string, msgs: GhlMessage[]): Promise<boolean> {
  if (msgs.some((m) => m.direction === "outbound" && SIGNUP_LINK.test(m.body ?? ""))) return true;
  if (await inBlockedStage("aaron", contactId)) return true;
  const c = await getContact("aaron", contactId);
  const mail = email(c.email);
  const number = phone(c.phone);
  const sales = await airtableListAll<Record<string, unknown>>(AARON_BASE_ID, AFFILIATE_PCN_TABLE);
  return sales.some(
    (r) => (mail !== "" && email(r.fields["Lead Email"]) === mail) || (number !== "" && phone(r.fields["Phone number"]) === number)
  );
}
