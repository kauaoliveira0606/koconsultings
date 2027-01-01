import type { NextRequest } from "next/server";
import { cortanaRaw } from "@/lib/collectors";

export const dynamic = "force-dynamic";

const PATHS = new Set(["attribution", "custom-metrics", "metrics", "conversions", "events", "products"]);

/** Temporary, read-only, admin login required (proxy.ts). */
export async function GET(request: NextRequest) {
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const path = query.path ?? "attribution";
  delete query.path;
  if (!PATHS.has(path)) return Response.json({ error: "unknown path" }, { status: 400 });
  return Response.json(await cortanaRaw(path, query));
}
