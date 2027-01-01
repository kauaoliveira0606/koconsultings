import type { NextRequest } from "next/server";
import { parseRangeFromRequest } from "@/lib/api-range";
import { getFrontEndData } from "@/lib/front-end";
import { frontEndStats } from "@/lib/front-end-metrics";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return Response.json(frontEndStats(await getFrontEndData(), parseRangeFromRequest(request)));
}
