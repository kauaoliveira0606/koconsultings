import { cronAllowed } from "@/lib/collectors";
import { BUSINESS_TIME_ZONE } from "@/lib/date-range";
import { syncAaronScorecard, syncFrontEndToScorecard } from "@/lib/front-end";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

/** 4 AM Eastern every day (vercel.json fires at 8 and 9 UTC, so it holds through daylight saving): the automatic numbers onto Bronson's and Aaron's Airtable Scorecards. */
export async function GET(request: Request) {
  if (!cronAllowed(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const hour = new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIME_ZONE, hour: "2-digit", hourCycle: "h23" }).format(new Date());
  if (hour !== "04") return Response.json({ skipped: `${hour}:00 Eastern` });
  // One offer failing never stops the other.
  const [bronson, aaron] = (await Promise.allSettled([syncFrontEndToScorecard(), syncAaronScorecard()])).map((r) =>
    r.status === "fulfilled" ? r.value : { error: r.reason instanceof Error ? r.reason.message : String(r.reason) },
  );
  return Response.json({ bronson, aaron }, { status: "error" in bronson || "error" in aaron ? 500 : 200 });
}
