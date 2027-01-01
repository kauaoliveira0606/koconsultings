import { cronAllowed } from "@/lib/collectors";
import { syncFrontEndToScorecard } from "@/lib/front-end";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

/** Hourly (vercel.json): Bronson's front end and Cortana ad numbers onto the Airtable Scorecard. */
export async function GET(request: Request) {
  if (!cronAllowed(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return Response.json(await syncFrontEndToScorecard());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
