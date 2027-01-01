import type { NextRequest } from "next/server";
import { getAdsDaily } from "@/lib/ads-cortana";
import { backfillAdsDay } from "@/lib/collectors";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

/** Temporary, admin login required (proxy.ts): rewrites one past day of Ads Daily from Cortana. */
export async function POST(request: NextRequest) {
  const date = request.nextUrl.searchParams.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Response.json({ error: "date" }, { status: 400 });
  const rows = (await getAdsDaily()).filter((r) => r.date === date).map((r) => ({ key: `${r.date}|${r.level}|${r.entityId}`, spend: r.spend }));
  try {
    return Response.json(await backfillAdsDay(date, rows));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
