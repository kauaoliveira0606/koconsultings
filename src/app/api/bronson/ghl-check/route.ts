/* eslint-disable @typescript-eslint/no-explicit-any */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Temporary, read-only, admin login required (proxy.ts). Counts only, no personal details. */
export async function GET() {
  const headers = { Authorization: `Bearer ${process.env.GHL_BRONSON_PIT}`, "Content-Type": "application/json", Accept: "application/json", "User-Agent": "Mozilla/5.0" };
  const loc = process.env.GHL_BRONSON_LOCATION_ID!;
  const base = "https://services.leadconnectorhq.com";
  const contacts: any[] = [];
  let total = 0, error: unknown = null, after: any = null;
  for (let p = 0; p < 15; p++) {
    const r = await fetch(`${base}/contacts/search`, { method: "POST", cache: "no-store", headers: { ...headers, Version: "2021-07-28" }, body: JSON.stringify({ locationId: loc, pageLimit: 100, ...(after ? { searchAfter: after } : {}), filters: [{ field: "dateAdded", operator: "range", value: { gte: "2026-12-29T05:00:00Z", lte: new Date().toISOString() } }] }) });
    if (!r.ok) { error = `${r.status} ${(await r.text()).slice(0, 300)}`; break; }
    const b: any = await r.json();
    total = b.total; contacts.push(...(b.contacts ?? []));
    after = b.contacts?.at(-1)?.searchAfter;
    if (!after || (b.contacts ?? []).length < 100) break;
  }
  const et = (d: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(d));
  const tally: Record<string, number> = {};
  const hit = (k: string) => (tally[k] = (tally[k] ?? 0) + 1);
  for (const c of contacts) {
    const tags = (c.tags ?? []).map((t: string) => t.toLowerCase());
    for (const t of tags) hit(`${et(c.dateAdded)} tag ${t}`);
    hit(`source ${c.source ?? null}`);
    for (const a of c.attributions ?? []) hit(`attr ${a.utmSessionSource ?? a.sessionSource ?? ""}|${a.medium ?? ""}|${a.utmSource ?? ""}`);
  }
  const callsRes = await fetch(`${base}/conversations/messages/export?${new URLSearchParams({ locationId: loc, channel: "Call", startDate: "2026-12-29T05:00:00Z", endDate: new Date().toISOString(), limit: "100" })}`, { cache: "no-store", headers: { ...headers, Version: "2021-04-15" } });
  const calls: any = await callsRes.json().catch(() => null);
  const one = contacts[0];
  const detail: any = one ? await (await fetch(`${base}/contacts/${one.id}`, { cache: "no-store", headers: { ...headers, Version: "2021-07-28" } })).json() : null;
  return Response.json({ total, got: contacts.length, error, keys: one ? Object.keys(one) : [], tally, calls: [callsRes.status, calls?.messages?.length, calls?.total], detailKeys: Object.keys(detail?.contact ?? {}), attribution: Object.keys(detail?.contact?.attributionSource ?? {}) });
}
