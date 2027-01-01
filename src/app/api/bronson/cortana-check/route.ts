import type { NextRequest } from "next/server";
import { cortanaDay } from "@/lib/collectors";
import { cortanaFields } from "@/lib/scorecard-sync";

export const dynamic = "force-dynamic";

/** Temporary, read-only, admin login required (proxy.ts). */
export async function GET(request: NextRequest) {
  const day = await cortanaDay(request.nextUrl.searchParams.get("date") ?? "");
  return Response.json({ meta: day.sources.find((s) => s.source === "Meta Ads"), campaigns: day.campaigns.length, fields: cortanaFields(day) });
}
