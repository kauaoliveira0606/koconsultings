import type { NextRequest } from "next/server";
import { cortana } from "@/lib/collectors";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Temporary, read-only: which Cortana groupings report visitors per page. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const out: Record<string, unknown> = {};
  for (const g of (q.get("by") ?? "page").split(",").slice(0, 6)) {
    try {
      const rows = await cortana(q.get("from") ?? "", q.get("to") ?? "", g, 300);
      out[g] = rows.slice(0, 40).map((r) => [String(r.dimension).split("?")[0], r.uniqueVisitors, r.pageViews, r.leads]);
    } catch (e) {
      out[g] = e instanceof Error ? e.message : String(e);
    }
  }
  return Response.json(out);
}
