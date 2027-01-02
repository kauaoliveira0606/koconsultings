// Temporary: compares Aaron's Cortana with what was typed. Removed right after.
import { cortanaDay } from "@/lib/collectors";
import { cortanaFields } from "@/lib/scorecard-sync";

export const dynamic = "force-dynamic";

export async function GET() {
  const days = ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"];
  const out = await Promise.all(
    days.map(async (d) => {
      try {
        const day = await cortanaDay(d, "aaron");
        const url = `https://app.usecortana.ai/api/v1/businesses/1faf129e-bfea-44a8-a862-d4f9a5e271c9/attribution?` + new URLSearchParams({ startDate: `${d}T00:00:00Z`, endDate: `${d}T23:59:59Z`, groupBy: "source" });
        const body = await (await fetch(url, { headers: { Authorization: `Bearer ${process.env.CORTANA_AARON_API_KEY}`, "User-Agent": "Mozilla/5.0", Accept: "application/json" }, cache: "no-store" })).json();
        const events = (body?.data?.data ?? []).flatMap((r: { dimension: string; conversions?: Record<string, { count?: number; revenue?: number }> }) => Object.entries(r.conversions ?? {}).map(([k, v]) => `${r.dimension}:${k}=${v.count}/${v.revenue}`));
        const f = cortanaFields(day, true);
        return { d, spend: f["Ad Spend Meta"], paid: f["Leads (Paid)"], org: f["Leads (Organic)"], src: day.sources.map((s) => `${s.source}:${s.leads}`), camps: day.campaigns.length, events };
      } catch (e) {
        return { d, error: String(e).slice(0, 200) };
      }
    }),
  );
  return Response.json(out);
}
