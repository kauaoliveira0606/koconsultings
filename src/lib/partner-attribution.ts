/** Attribution for the tools read live from the partner sites behind /agency/affiliates. One tool at a time, never mixed. */
import { loadTracker, type AccountKey } from "@/lib/affiliate-tracker";
import { attributionWaitDays, buildAttributionPeriods, computeAttributionBuckets } from "@/lib/attribution";

/** `from` is the week of the tool's first deal. */
export type PartnerTools = Record<string, { from: string; source: string }>;

export async function partnerAttribution(tool: string, tools: PartnerTools, account: AccountKey): Promise<Response> {
  const partner = tools[tool];
  if (!partner) return Response.json({ error: "Unknown tool" }, { status: 400 });
  const { events, closes, sources } = await loadTracker();
  // A partner site that didn't answer is an error, never a 0% rate.
  if (!sources.some((s) => s.ok && s.source.startsWith(partner.source))) {
    return Response.json({ error: `${partner.source} didn't answer` }, { status: 502 });
  }
  const sales = events
    .filter((e) => e.account === account && e.type === "purchase" && !e.reversed)
    .map((e) => ({ date: e.date, brand: e.brand, purchases: 1 }));
  const deals = closes.filter((c) => c.account === account);
  const opts = { periodsFrom: partner.from, dataFloor: partner.from };
  const buckets = (granularity: "month" | "week") =>
    computeAttributionBuckets(buildAttributionPeriods(granularity, opts), sales, deals, [tool], partner.from, undefined, attributionWaitDays(tool));
  return Response.json({ brands: [tool], month: buckets("month"), week: buckets("week") });
}
