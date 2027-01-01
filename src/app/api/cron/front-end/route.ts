import { cronAllowed } from "@/lib/collectors";
import { BUSINESS_TIME_ZONE } from "@/lib/date-range";
import { syncFrontEndToScorecard } from "@/lib/front-end";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

/** 4 AM Eastern every day (vercel.json fires at 8 and 9 UTC, so it holds through daylight saving): Bronson's front end and Cortana ad numbers onto the Airtable Scorecard. */
export async function GET(request: Request) {
  if (!cronAllowed(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const hour = new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIME_ZONE, hour: "2-digit", hourCycle: "h23" }).format(new Date());
  if (hour !== "04") return Response.json({ skipped: `${hour}:00 Eastern` });
  try {
    return Response.json(await syncFrontEndToScorecard());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
