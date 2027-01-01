/* eslint-disable @typescript-eslint/no-explicit-any */
export const dynamic = "force-dynamic";

/** Temporary, read-only, admin login required (proxy.ts): the link parameters Cortana saw per source, values only for utm keys. */
export async function GET(request: Request) {
  const groupBy = new URL(request.url).searchParams.get("g") ?? "source";
  const r = await fetch(`https://app.usecortana.ai/api/v1/businesses/d71db67b-c468-4d33-a5d0-22677e8ed1bc/attribution?startDate=2027-01-01T00:00:00Z&endDate=2027-01-01T23:59:59Z&groupBy=${groupBy}`, { cache: "no-store", headers: { Authorization: `Bearer ${process.env.CORTANA_API_KEY}`, Accept: "application/json", "User-Agent": "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/120 Safari/537.36" } });
  const b: any = await r.json();
  return Response.json((b?.data?.data ?? []).map((x: any) => ({ d: x.dimension, key: x.dimensionKey, ref: x.fullReferrerUrl, leads: x.leads, v: x.uniqueVisitors })));
}
