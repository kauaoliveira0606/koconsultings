import type { NextRequest } from "next/server";
import { getAaronPaidPnl } from "@/lib/aaron-paid-pnl";
import { parseRangeFromRequest } from "@/lib/api-range";

// Expenses are read live (never cached), so this can't be statically revalidated.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return Response.json(await getAaronPaidPnl(parseRangeFromRequest(request)));
}
