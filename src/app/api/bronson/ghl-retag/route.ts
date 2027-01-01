/* eslint-disable @typescript-eslint/no-explicit-any */
import { getLeads } from "@/lib/airtable/tables";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const H = () => ({ Authorization: `Bearer ${process.env.GHL_BRONSON_PIT}`, "Content-Type": "application/json", Accept: "application/json", "User-Agent": "Mozilla/5.0", Version: "2021-07-28" });
const API = "https://services.leadconnectorhq.com";

/** Temporary, admin login required (proxy.ts). GET: GHL automations by name. POST: /ai leads (Paid in Airtable since Dec 30) from "Base44 Organic" to paid; dry unless ?go=1. */
export async function GET() {
  const r = await fetch(`${API}/workflows/?locationId=${process.env.GHL_BRONSON_LOCATION_ID}`, { headers: H(), cache: "no-store" });
  const b: any = await r.json();
  return Response.json({ status: r.status, error: r.ok ? null : b?.message, list: (b.workflows ?? []).map((w: any) => `${w.status}: ${w.name}`) });
}

export async function POST(request: Request) {
  const q = new URL(request.url).searchParams;
  const go = q.get("go") === "1";
  const tag = q.get("tag") === "base44" ? "base44 paid" : "meta ads";
  const drop = q.get("drop") === "1";
  const emails = new Set((await getLeads()).filter((l) => l.source === "Paid" && l.email && (l.createdAt ?? "") >= "2026-12-30").map((l) => l.email!.trim().toLowerCase()));
  const out = { leads: emails.size, found: 0, tagged: 0, already: 0, dropped: 0, failed: 0 };
  for (const email of emails) {
    const r = await fetch(`${API}/contacts/search`, { method: "POST", headers: H(), cache: "no-store", body: JSON.stringify({ locationId: process.env.GHL_BRONSON_LOCATION_ID, pageLimit: 5, filters: [{ field: "email", operator: "eq", value: email }] }) });
    const c = ((await r.json()) as any)?.contacts?.[0];
    if (!r.ok || !c) { out.failed += r.ok ? 0 : 1; continue; }
    out.found += 1;
    const tags = (c.tags ?? []).map((t: string) => t.toLowerCase());
    if (tags.includes(tag)) out.already += 1;
    else if (go) {
      const t = await fetch(`${API}/contacts/${c.id}/tags`, { method: "POST", headers: H(), body: JSON.stringify({ tags: [tag] }) });
      if (t.ok) out.tagged += 1; else { out.failed += 1; continue; }
    }
    if (go && drop && tags.includes("base44 organic")) {
      const t = await fetch(`${API}/contacts/${c.id}/tags`, { method: "DELETE", headers: H(), body: JSON.stringify({ tags: ["base44 organic"] }) });
      if (t.ok) out.dropped += 1; else out.failed += 1;
    }
    await new Promise((s) => setTimeout(s, 150));
  }
  return Response.json(out);
}
