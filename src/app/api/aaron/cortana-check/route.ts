// Temporary: compares Cortana's two lead counts with what was typed. Removed right after.
import { cortanaDay } from "@/lib/collectors";
import { cortanaFields } from "@/lib/scorecard-sync";

export const dynamic = "force-dynamic";

const DAYS = ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"];

export async function GET() {
  const aaron = await Promise.all(DAYS.map(async (d) => { const f = cortanaFields(await cortanaDay(d, "aaron")); return [d, f["Leads (Paid)"], f["Leads (Organic)"]].join(" "); }));
  const bronson = await Promise.all(
    DAYS.map(async (d) => {
      const url = `https://app.usecortana.ai/api/v1/businesses/d71db67b-c468-4d33-a5d0-22677e8ed1bc/attribution?` + new URLSearchParams({ startDate: `${d}T00:00:00Z`, endDate: `${d}T23:59:59Z`, groupBy: "source" });
      const body = await (await fetch(url, { headers: { Authorization: `Bearer ${process.env.CORTANA_API_KEY}`, "User-Agent": "Mozilla/5.0", Accept: "application/json" }, cache: "no-store" })).json();
      const rows = (body?.data?.data ?? []) as { dimension: string; leads?: number; conversions?: { lead?: { count?: number } } }[];
      return d + " " + rows.filter((r) => r.leads || r.conversions?.lead?.count).map((r) => `${r.dimension}:${r.leads}/${r.conversions?.lead?.count ?? 0}`).join(", ");
    }),
  );
  return Response.json({ aaron, bronson });
}
