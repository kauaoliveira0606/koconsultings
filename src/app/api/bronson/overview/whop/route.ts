import type { NextRequest } from "next/server";
import { parseRangeFromRequest } from "@/lib/api-range";
import { getBronsonWhop } from "@/lib/bronson-whop";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return Response.json(await getBronsonWhop(parseRangeFromRequest(request)));
}
