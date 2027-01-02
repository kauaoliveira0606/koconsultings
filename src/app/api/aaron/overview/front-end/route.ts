import type { NextRequest } from "next/server";
import { getAaronFrontEndData } from "@/lib/aaron-front-end";
import { parseRangeFromRequest } from "@/lib/api-range";
import { frontEndStats } from "@/lib/front-end-metrics";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return Response.json(frontEndStats(await getAaronFrontEndData(), parseRangeFromRequest(request)));
}
