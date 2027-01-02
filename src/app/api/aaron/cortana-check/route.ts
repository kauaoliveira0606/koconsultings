/* eslint-disable @typescript-eslint/no-explicit-any */
/** Temporary: can the dashboard's Cortana key read Aaron's business, and what is in it. Totals only. */

export const dynamic = "force-dynamic";
const BUSINESS = "1faf129e-bfea-44a8-a862-d4f9a5e271c9";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const from = q.get("from") ?? "2026-12-29";
  const to = q.get("to") ?? from;
  const out: Record<string, unknown> = {};
  for (const groupBy of ["source", "campaign"]) {
    const res = await fetch(
      `https://app.usecortana.ai/api/v1/businesses/${BUSINESS}/attribution?` + new URLSearchParams({ startDate: `${from}T00:00:00Z`, endDate: `${to}T23:59:59Z`, groupBy }),
      { headers: { Authorization: `Bearer ${process.env.CORTANA_API_KEY}`, Accept: "application/json", "User-Agent": "Mozilla/5.0" }, cache: "no-store" },
    );
    const body = (await res.json().catch(() => null)) as any;
    out[groupBy] = {
      status: res.status,
      error: res.ok ? undefined : body?.error,
      rows: (body?.data?.data ?? []).map((r: any) => ({ name: r.dimension, leads: r.leads, spend: r.spent, impressions: r.impressions, clicks: r.inlineLinkClicks, conv: Object.fromEntries(Object.entries(r.conversions ?? {}).map(([k, v]: any) => [k, [v.count, v.revenue]])) })),
    };
  }
  return Response.json(out);
}
